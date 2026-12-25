//! Read the physical rectangle of the same HMONITOR that the recorder uses.
//! No screenshot files or monitor-index assumptions.
use std::{ffi::c_void, fmt::Write, ptr::null_mut};
type Handle = *mut c_void;
#[repr(C)]
#[derive(Default)]
struct Info {
    size: u32,
    rect: [i32; 4],
    work: [i32; 4],
    flags: u32,
}
#[repr(C)]
#[derive(Default)]
struct BitmapInfo {
    size: u32,
    width: i32,
    height: i32,
    planes: u16,
    bits: u16,
    compression: u32,
    bytes: u32,
    dx: i32,
    dy: i32,
    colors: u32,
    important: u32,
    rgb: u32,
}
#[link(name = "user32")]
unsafe extern "system" {
    fn GetMonitorInfoW(m: Handle, info: *mut Info) -> i32;
    fn GetDC(hwnd: Handle) -> Handle;
    fn ReleaseDC(hwnd: Handle, dc: Handle) -> i32;
    fn SetThreadDpiAwarenessContext(context: Handle) -> Handle;
}
#[link(name = "gdi32")]
unsafe extern "system" {
    fn CreateCompatibleDC(dc: Handle) -> Handle;
    fn DeleteDC(dc: Handle) -> i32;
    fn DeleteObject(obj: Handle) -> i32;
    fn SelectObject(dc: Handle, obj: Handle) -> Handle;
    fn CreateDIBSection(
        dc: Handle,
        info: *const BitmapInfo,
        usage: u32,
        bits: *mut Handle,
        section: Handle,
        offset: u32,
    ) -> Handle;
    fn SetStretchBltMode(dc: Handle, mode: i32) -> i32;
    fn SetBrushOrgEx(dc: Handle, x: i32, y: i32, old: Handle) -> i32;
    fn StretchBlt(
        dst: Handle,
        x: i32,
        y: i32,
        w: i32,
        h: i32,
        src: Handle,
        sx: i32,
        sy: i32,
        sw: i32,
        sh: i32,
        rop: u32,
    ) -> i32;
    fn GdiFlush() -> i32;
}

pub fn snapshot(monitor: usize) -> Option<serde_json::Value> {
    // Per-monitor v2 avoids mixing logical coordinates and physical pixels.
    // This runs synchronously in the short-lived --sources process.
    unsafe {
        let old = SetThreadDpiAwarenessContext(-4isize as Handle);
        let mut info = Info {
            size: std::mem::size_of::<Info>() as u32,
            ..Default::default()
        };
        let result = if GetMonitorInfoW(monitor as Handle, &mut info) != 0 {
            let [x, y, right, bottom] = info.rect;
            let (sw, sh) = (right - x, bottom - y);
            let scale = (960.0 / sw as f64).min(600.0 / sh as f64).min(1.0);
            let (w, h) = (
                (scale * sw as f64).round() as i32,
                (scale * sh as f64).round() as i32,
            );
            let mut preview = serde_json::json!({"width":sw,"height":sh,"primary":info.flags&1!=0,"w":w,"h":h});
            let dc = GetDC(null_mut());
            if !dc.is_null() {
                if w > 0 && h > 0 && w <= 960 && h <= 600 {
                    let mem = CreateCompatibleDC(dc);
                    if !mem.is_null() {
                        let header = BitmapInfo {
                            size: 40,
                            width: w,
                            height: -h,
                            planes: 1,
                            bits: 32,
                            ..Default::default()
                        };
                        let mut pixels = null_mut();
                        let bitmap = CreateDIBSection(dc, &header, 0, &mut pixels, null_mut(), 0);
                        if !bitmap.is_null() {
                            let saved = SelectObject(mem, bitmap);
                            if !saved.is_null() {
                                SetStretchBltMode(mem, 4);
                                SetBrushOrgEx(mem, 0, 0, null_mut());
                                if !pixels.is_null()
                                    && StretchBlt(mem, 0, 0, w, h, dc, x, y, sw, sh, 0x00cc0020)
                                        != 0
                                    && GdiFlush() != 0
                                {
                                    // Top-down 32-bit DIB rows have no additional padding.
                                    let bytes = std::slice::from_raw_parts(
                                        pixels.cast::<u8>(),
                                        (w * h * 4) as usize,
                                    );
                                    let mut hex = String::with_capacity(bytes.len() * 2);
                                    for px in bytes.chunks_exact(4) {
                                        let _ = write!(
                                            hex,
                                            "{:02x}{:02x}{:02x}ff",
                                            px[0], px[1], px[2]
                                        );
                                    }
                                    preview["bgra"] = hex.into();
                                }
                                SelectObject(mem, saved);
                            }
                            DeleteObject(bitmap);
                        }
                        DeleteDC(mem);
                    }
                }
                ReleaseDC(null_mut(), dc);
            }
            Some(preview)
        } else {
            None
        };
        if !old.is_null() {
            SetThreadDpiAwarenessContext(old);
        }
        result
    }
}

