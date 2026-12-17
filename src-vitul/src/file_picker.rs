use base64::{engine::general_purpose::STANDARD, Engine as _};
use objc2::{msg_send, rc::Retained, ClassType};
use objc2_app_kit::{NSModalResponseCancel, NSModalResponseOK, NSOpenPanel};
use objc2_foundation::{NSArray, NSString};
use serde::Serialize;
use std::{
    fs::OpenOptions,
    io::Read,
    os::unix::fs::OpenOptionsExt,
    path::{Path, PathBuf},
};

const IMAGE_EXTENSIONS: [&str; 6] = ["png", "jpg", "jpeg", "webp", "gif", "bmp"];
const MAX_IMAGES: usize = 4;
const MAX_IMAGE_BYTES: u64 = 5 * 1024 * 1024;

#[derive(Serialize)]
struct PickedImage {
    name: String,
    data: String,
}

#[derive(Clone, Copy, Eq, Ord, PartialEq, PartialOrd, Serialize)]
#[serde(rename_all = "kebab-case")]
enum PickIssue {
    Limit,
    Unreadable,
    TooLarge,
}

#[derive(Default, Serialize)]
pub(crate) struct PickedImages {
    files: Vec<PickedImage>,
    #[serde(skip_serializing_if = "Option::is_none")]
    issue: Option<PickIssue>,
}

#[tauri::command]
pub(crate) async fn pick_chat_images(
    app: tauri::AppHandle,
    limit: usize,
) -> Result<PickedImages, String> {
    let limit = limit.min(MAX_IMAGES);
    if limit == 0 {
        return Ok(PickedImages::default());
    }

    let (sender, mut receiver) = tauri::async_runtime::channel(1);
    app.run_on_main_thread(move || {
        let _ = sender.try_send(choose_image_paths(limit));
    })
    .map_err(|error| error.to_string())?;

    let (paths, over_limit) = receiver
        .recv()
        .await
        .ok_or_else(|| "Image selection did not complete.".to_owned())??;

    tauri::async_runtime::spawn_blocking(move || {
        let mut result = PickedImages {
            issue: over_limit.then_some(PickIssue::Limit),
            ..Default::default()
        };
        for path in paths {
            match path
                .as_deref()
                .ok_or(PickIssue::Unreadable)
                .and_then(read_image)
            {
                Ok(image) => result.files.push(image),
                Err(issue) => result.issue = result.issue.max(Some(issue)),
            }
        }
        result
    })
    .await
    .map_err(|error| error.to_string())
}

fn choose_image_paths(limit: usize) -> Result<(Vec<Option<PathBuf>>, bool), String> {
    // This runs on the main thread. AppKit may return nil if its panel service is unavailable.
    let panel: Option<Retained<NSOpenPanel>> =
        unsafe { msg_send![NSOpenPanel::class(), openPanel] };
    let panel = panel.ok_or_else(|| "Could not open the image picker.".to_owned())?;
    let extensions = IMAGE_EXTENSIONS.map(NSString::from_str);
    let allowed_types = NSArray::from_retained_slice(&extensions);

    panel.setCanChooseFiles(true);
    panel.setCanChooseDirectories(false);
    panel.setAllowsMultipleSelection(limit > 1);
    panel.setAllowsOtherFileTypes(false);
    // Use the file-type API available on the app's minimum supported macOS version.
    #[allow(deprecated)]
    panel.setAllowedFileTypes(Some(&allowed_types));

    match panel.runModal() {
        response if response == NSModalResponseOK => {
            let urls = panel.URLs();
            let paths = urls
                .iter()
                .take(limit)
                .map(|url| {
                    url.isFileURL()
                        .then(|| url.path())
                        .flatten()
                        .map(|path| PathBuf::from(path.to_string()))
                })
                .collect();
            Ok((paths, urls.count() > limit))
        }
        response if response == NSModalResponseCancel => Ok((Vec::new(), false)),
        _ => Err("Could not open the image picker.".into()),
    }
}

fn read_image(path: &Path) -> Result<PickedImage, PickIssue> {
    let extension = path
        .extension()
        .and_then(|extension| extension.to_str())
        .ok_or(PickIssue::Unreadable)?;
    let name = path.file_name().ok_or(PickIssue::Unreadable)?;
    if !IMAGE_EXTENSIONS
        .iter()
        .any(|allowed| extension.eq_ignore_ascii_case(allowed))
    {
        return Err(PickIssue::Unreadable);
    }

    let file = OpenOptions::new()
        .read(true)
        // A special file named with an image extension must not block the open.
        .custom_flags(libc::O_NONBLOCK)
        .open(path)
        .map_err(|_| PickIssue::Unreadable)?;
    let metadata = file.metadata().map_err(|_| PickIssue::Unreadable)?;
    if !metadata.is_file() {
        return Err(PickIssue::Unreadable);
    }
    if metadata.len() > MAX_IMAGE_BYTES {
        return Err(PickIssue::TooLarge);
    }

    let mut bytes = Vec::new();
    file.take(MAX_IMAGE_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| PickIssue::Unreadable)?;
    if bytes.len() as u64 > MAX_IMAGE_BYTES {
        return Err(PickIssue::TooLarge);
    }
    if bytes.is_empty() {
        return Err(PickIssue::Unreadable);
    }

    Ok(PickedImage {
        name: name.to_string_lossy().into_owned(),
        data: STANDARD.encode(&bytes),
    })
}
