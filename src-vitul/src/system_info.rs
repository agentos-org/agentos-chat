use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    platform: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    os_version: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    hostname: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    number_of_processors: Option<usize>,
    path_separator: char,
}

#[tauri::command]
pub fn get_system_info() -> SystemInfo {
    let (os_version, hostname) = platform_details();
    SystemInfo {
        platform: std::env::consts::OS,
        os_version,
        hostname,
        number_of_processors: std::thread::available_parallelism()
            .ok()
            .map(|count| count.get()),
        path_separator: std::path::MAIN_SEPARATOR,
    }
}

#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
fn nonempty(value: String) -> Option<String> {
    let trimmed = value.trim();
    (!trimmed.is_empty()).then(|| trimmed.to_owned())
}

#[cfg(target_os = "macos")]
fn platform_details() -> (Option<String>, Option<String>) {
    let info = objc2_foundation::NSProcessInfo::processInfo();
    (
        nonempty(info.operatingSystemVersionString().to_string()),
        nonempty(info.hostName().to_string()),
    )
}

#[cfg(target_os = "windows")]
fn platform_details() -> (Option<String>, Option<String>) {
    let version = windows_version::OsVersion::current();
    let os_version = (version.major != 0)
        .then(|| format!("{}.{}.{}", version.major, version.minor, version.build));
    (os_version, windows_hostname())
}

#[cfg(target_os = "windows")]
fn windows_hostname() -> Option<String> {
    use windows_sys::Win32::System::SystemInformation::{
        ComputerNameDnsHostname, GetComputerNameExW,
    };

    let mut name = [0u16; 256];
    let mut length = name.len() as u32;
    // The API receives a writable UTF-16 buffer sized by length in code units.
    let ok = unsafe { GetComputerNameExW(ComputerNameDnsHostname, name.as_mut_ptr(), &mut length) };
    if ok == 0 {
        return None;
    }
    String::from_utf16(name.get(..length as usize)?)
        .ok()
        .and_then(nonempty)
}

#[cfg(target_os = "linux")]
fn platform_details() -> (Option<String>, Option<String>) {
    let read_system_file = |path| std::fs::read_to_string(path).ok().and_then(nonempty);
    (
        read_system_file("/proc/sys/kernel/osrelease"),
        read_system_file("/proc/sys/kernel/hostname"),
    )
}

#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
fn platform_details() -> (Option<String>, Option<String>) {
    (None, None)
}
