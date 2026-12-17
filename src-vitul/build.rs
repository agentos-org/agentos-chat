use std::fs;

fn main() {
    // Vitul writes the desktop projection, which the crates.io runtime reads under Tauri's name.
    println!("cargo:rerun-if-changed=vitul.conf.json");
    let projection =
        fs::read("vitul.conf.json").expect("run Vitul to generate the runtime configuration");
    if fs::read("tauri.conf.json").ok().as_deref() != Some(projection.as_slice()) {
        fs::write("tauri.conf.json", projection).expect("could not save the runtime configuration");
    }
    tauri_build::build();
}
