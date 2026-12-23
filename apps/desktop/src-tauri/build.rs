fn main() {
    #[cfg(target_os = "macos")] helper();
    tauri_build::build()
}

/// Compiles `helper/main.swift` into the sidecar Tauri bundles next to the app (`bundle.externalBin` in tauri.macos.conf.json).
#[cfg(target_os = "macos")]
fn helper() {
    let triple = std::env::var("TARGET").unwrap_or_default();
    if !triple.contains("apple-darwin") { return; }
    println!("cargo:rerun-if-changed=helper/main.swift");
    println!("cargo:rerun-if-changed=Info.plist");
    let arch = if triple.starts_with("aarch64") { "arm64" } else { "x86_64" };
    std::fs::create_dir_all("bin").expect("could not make bin/");
    let out = format!("bin/flick-native-{triple}");
    let ok = std::process::Command::new("xcrun")
        .args(["swiftc", "-O", "-swift-version", "5", "-target", &format!("{arch}-apple-macos12.0"), "-o", &out, "helper/main.swift", "-Xlinker", "-sectcreate", "-Xlinker", "__TEXT", "-Xlinker", "__info_plist", "-Xlinker", "Info.plist"])
        .status().map(|s| s.success()).unwrap_or(false);
    assert!(ok, "swiftc could not build helper/main.swift. Install the Xcode command line tools (xcode-select --install).");
}
