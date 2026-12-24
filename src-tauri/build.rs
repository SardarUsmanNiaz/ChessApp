fn main() {
    // ONNX Runtime links DirectML, which older copies of Windows lack. Bots run on the processor,
    // so it is only looked for if it is ever called.
    if std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc") {
        println!("cargo:rustc-link-arg-bins=/DELAYLOAD:DirectML.dll");
        println!("cargo:rustc-link-arg-bins=delayimp.lib");
    }
    tauri_build::build()
}
