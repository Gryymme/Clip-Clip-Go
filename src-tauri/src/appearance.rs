//! Window-local presentation only. No system settings are written.
use std::{ffi::c_void, mem::size_of, ptr::null_mut, sync::Mutex};
use windows_sys::Win32::{
    Foundation::HWND,
    Graphics::Dwm::*,
    System::{
        Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS},
        Registry::*,
    },
    UI::{
        Accessibility::{HCF_HIGHCONTRASTON, HIGHCONTRASTW},
        Controls::MARGINS,
        WindowsAndMessaging::{SystemParametersInfoW, SPI_GETHIGHCONTRAST},
    },
};

#[derive(Default)]
pub struct Appearance(Mutex<Option<(bool, bool)>>);

#[derive(Clone, Copy, Debug, PartialEq)]
enum Material {
    Clear,
    Extend(bool),
    Acrylic,
}

fn configure_material(glass: bool, mut apply: impl FnMut(Material) -> bool) -> bool {
    let cleared = apply(Material::Clear);
    let active = glass && cleared && apply(Material::Extend(true)) && apply(Material::Acrylic);
    if !active {
        apply(Material::Clear);
        apply(Material::Extend(false));
    }
    active
}

fn attribute(hwnd: HWND, name: i32, value: i32) -> bool {
    // Each attribute here takes 32 bits (enum/BOOL/COLORREF). HWND is app-owned.
    unsafe {
        DwmSetWindowAttribute(
            hwnd,
            name as u32,
            &value as *const _ as *const c_void,
            size_of::<i32>() as u32,
        ) >= 0
    }
}

fn configure_frame(hwnd: HWND, dark: bool) -> bool {
    // DWM owns both the standard rounded clip and its native border thickness.
    // Explicit neutral COLORREFs avoid the system accent in either focus state.
    let rounded = attribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND);
    let outlined = attribute(
        hwnd,
        DWMWA_BORDER_COLOR,
        if dark { 0x00484848 } else { 0x00c0c0c0 },
    );
    rounded && outlined
}

pub fn round(window: &tauri::WebviewWindow) -> Result<(), String> {
    let hwnd = window.hwnd().map_err(|error| error.to_string())?.0 as HWND;
    configure_frame(hwnd, window.theme().ok() == Some(tauri::Theme::Dark));
    Ok(())
}

pub fn refresh_frame(window: &tauri::Window) {
    use tauri::Manager;
    if window.label() != "main" {
        return;
    }
    let state = window.state::<Appearance>();
    // A synchronous native notification must not wait on an in-progress theme
    // command. That command applies the final border itself after the material.
    let dark = match state.0.try_lock() {
        Ok(previous) => (*previous).map(|(dark, _)| dark),
        Err(_) => return,
    }
    .unwrap_or_else(|| window.theme().ok() == Some(tauri::Theme::Dark));
    if let Ok(hwnd) = window.hwnd() {
        configure_frame(hwnd.0 as HWND, dark);
    }
}

fn effects_allowed() -> bool {
    let mut contrast = HIGHCONTRASTW {
        cbSize: size_of::<HIGHCONTRASTW>() as u32,
        ..Default::default()
    };
    let mut power = SYSTEM_POWER_STATUS::default();
    unsafe {
        if SystemParametersInfoW(
            SPI_GETHIGHCONTRAST,
            contrast.cbSize,
            &mut contrast as *mut _ as *mut c_void,
            0,
        ) == 0
            || contrast.dwFlags & HCF_HIGHCONTRASTON != 0
        {
            return false;
        }
        if GetSystemPowerStatus(&mut power) != 0 && power.SystemStatusFlag != 0 {
            return false;
        }
    }
    // Read Microsoft's documented per-user transparency preference, never mutate it.
    let key: Vec<u16> = "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize\0"
        .encode_utf16()
        .collect();
    let name: Vec<u16> = "EnableTransparency\0".encode_utf16().collect();
    let mut enabled = 0u32;
    let mut bytes = size_of::<u32>() as u32;
    unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            key.as_ptr(),
            name.as_ptr(),
            RRF_RT_REG_DWORD,
            null_mut(),
            &mut enabled as *mut _ as *mut c_void,
            &mut bytes,
        ) == 0
            && enabled != 0
    }
}

#[tauri::command]
pub fn set_appearance(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, Appearance>,
    dark: bool,
    glass: bool,
) -> Result<bool, String> {
    let hwnd = window.hwnd().map_err(|e| e.to_string())?.0 as HWND;
    let glass = glass && effects_allowed();
    let mut previous = state.0.lock().map_err(|_| "Appearance is unavailable")?;
    if *previous == Some((dark, glass)) {
        configure_frame(hwnd, dark);
        return Ok(glass);
    }
    // Remove the previous material before applying another one. Supported DWM
    // Desktop Acrylic requires Windows 11 22H2 (22621); failure stays solid.
    attribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, i32::from(dark));
    let active = configure_material(glass, |operation| apply_material(hwnd, operation));
    configure_frame(hwnd, dark);
    // Failed requests are retried on the next policy refresh, successful ones
    // avoid recreating the effect on every poll.
    *previous = Some((dark, active));
    Ok(active)
}

fn apply_material(hwnd: HWND, operation: Material) -> bool {
    match operation {
        Material::Clear => attribute(hwnd, DWMWA_SYSTEMBACKDROP_TYPE, DWMSBT_NONE),
        Material::Acrylic => attribute(hwnd, DWMWA_SYSTEMBACKDROP_TYPE, DWMSBT_TRANSIENTWINDOW),
        Material::Extend(glass) => {
            let margins = MARGINS {
                // Extend the backdrop only for glass. Opaque mode restores the
                // original zero margins; Tauri owns the borderless shadow frame.
                cxLeftWidth: if glass { -1 } else { 0 },
                ..Default::default()
            };
            unsafe { DwmExtendFrameIntoClientArea(hwnd, &margins) >= 0 }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn glass_failure_rolls_back_and_solid_switch_clears_previous_material() {
        for failure in [Material::Clear, Material::Extend(true), Material::Acrylic] {
            let mut calls = Vec::new();
            assert!(!configure_material(true, |op| {
                calls.push(op);
                op != failure
            }));
            assert_eq!(
                &calls[calls.len() - 2..],
                &[Material::Clear, Material::Extend(false)]
            );
        }
        let mut calls = Vec::new();
        assert!(!configure_material(false, |op| {
            calls.push(op);
            true
        }));
        assert!(!calls.contains(&Material::Acrylic));
        assert_eq!(calls.last(), Some(&Material::Extend(false)));
    }
    #[test]
    fn glass_is_exposed_only_after_clear_frame_and_material_succeed() {
        let mut calls = Vec::new();
        assert!(configure_material(true, |op| {
            calls.push(op);
            true
        }));
        assert_eq!(
            calls,
            [Material::Clear, Material::Extend(true), Material::Acrylic]
        );
    }
    #[test]
    fn native_border_is_accepted_across_repeated_glass_solid_and_activation_changes() {
        use windows_sys::Win32::Foundation::RECT;
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            CreateWindowExW, DestroyWindow, GetClientRect, GetWindowRect, IsWindowVisible,
            SendMessageW, WM_NCACTIVATE, WS_OVERLAPPEDWINDOW,
        };
        // Invisible API fixture only: no app/helper window is shown. This checks
        // HRESULTs/state and stable bounds, never native visual corner quality.
        let class: Vec<u16> = "STATIC\0".encode_utf16().collect();
        let hwnd = unsafe {
            CreateWindowExW(
                0,
                class.as_ptr(),
                std::ptr::null(),
                WS_OVERLAPPEDWINDOW,
                0,
                0,
                640,
                480,
                null_mut(),
                null_mut(),
                null_mut(),
                std::ptr::null(),
            )
        };
        assert!(!hwnd.is_null());
        struct Destroy(HWND);
        impl Drop for Destroy {
            fn drop(&mut self) {
                unsafe {
                    DestroyWindow(self.0);
                }
            }
        }
        let _destroy = Destroy(hwnd);
        if !attribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND) {
            eprintln!("Windows-managed border/rounding APIs unavailable; stock frame retained.");
            return;
        }
        let mut before = RECT::default();
        let mut client_before = RECT::default();
        unsafe {
            assert_ne!(GetWindowRect(hwnd, &mut before), 0);
            assert_ne!(GetClientRect(hwnd, &mut client_before), 0);
        }
        let read = |name| {
            let mut value = 0i32;
            let result = unsafe {
                DwmGetWindowAttribute(
                    hwnd,
                    name as u32,
                    &mut value as *mut _ as *mut c_void,
                    size_of::<i32>() as u32,
                )
            };
            assert!(result >= 0);
            value
        };
        for _ in 0..3 {
            for (dark, glass) in [(false, true), (true, true), (false, false), (true, false)] {
                assert!(attribute(
                    hwnd,
                    DWMWA_USE_IMMERSIVE_DARK_MODE,
                    i32::from(dark)
                ));
                let active = configure_material(glass, |op| apply_material(hwnd, op));
                assert!(configure_frame(hwnd, dark));
                assert_eq!(read(DWMWA_WINDOW_CORNER_PREFERENCE), DWMWCP_ROUND);
                // SYSTEMBACKDROP_TYPE requires 22621; older Windows can still
                // support the border while correctly falling back to solid.
                let mut material = 0i32;
                let result = unsafe {
                    DwmGetWindowAttribute(
                        hwnd,
                        DWMWA_SYSTEMBACKDROP_TYPE as u32,
                        &mut material as *mut _ as *mut c_void,
                        size_of::<i32>() as u32,
                    )
                };
                if result >= 0 {
                    assert_eq!(
                        material,
                        if active {
                            DWMSBT_TRANSIENTWINDOW
                        } else {
                            DWMSBT_NONE
                        }
                    );
                }
                for focused in [false, true] {
                    unsafe {
                        SendMessageW(hwnd, WM_NCACTIVATE, usize::from(focused), 0);
                    }
                    assert!(configure_frame(hwnd, dark));
                    assert_eq!(read(DWMWA_WINDOW_CORNER_PREFERENCE), DWMWCP_ROUND);
                }
                let mut after = RECT::default();
                let mut client_after = RECT::default();
                unsafe {
                    assert_ne!(GetWindowRect(hwnd, &mut after), 0);
                    assert_ne!(GetClientRect(hwnd, &mut client_after), 0);
                    assert_eq!(IsWindowVisible(hwnd), 0);
                }
                assert_eq!(
                    (before.left, before.top, before.right, before.bottom),
                    (after.left, after.top, after.right, after.bottom)
                );
                assert_eq!(
                    (
                        client_before.left,
                        client_before.top,
                        client_before.right,
                        client_before.bottom
                    ),
                    (
                        client_after.left,
                        client_after.top,
                        client_after.right,
                        client_after.bottom
                    )
                );
            }
        }
    }
}
