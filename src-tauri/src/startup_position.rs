// Called once in setup while the only window is still hidden.
pub fn center(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    let Some(monitor) = window.primary_monitor()? else {
        return Ok(());
    };
    center_on_monitor(window, &monitor, false)
}

pub fn center_on_monitor(
    window: &tauri::WebviewWindow,
    monitor: &tauri::Monitor,
    fit: bool,
) -> tauri::Result<()> {
    let area = monitor.work_area();
    // Both APIs report physical pixels, including taskbar offsets and monitor DPI.
    // A move between DPI domains can resize the window synchronously; remeasure once.
    for pass in 0..2 {
        if fit && pass == 1 {
            let inner = window.inner_size()?;
            let outer = window.outer_size()?;
            let width = fitted_client(inner.width, outer.width, area.size.width);
            let height = fitted_client(inner.height, outer.height, area.size.height);
            if width != inner.width || height != inner.height {
                window.set_size(tauri::PhysicalSize::new(width, height))?;
            }
        }
        let size = window.outer_size()?;
        window.set_position(tauri::PhysicalPosition::new(
            coordinate(area.position.x, area.size.width, size.width),
            coordinate(area.position.y, area.size.height, size.height),
        ))?;
    }
    Ok(())
}

fn fitted_client(inner: u32, outer: u32, available: u32) -> u32 {
    inner.min(available.saturating_sub(outer.saturating_sub(inner)).max(1))
}

fn coordinate(origin: i32, available: u32, extent: u32) -> i32 {
    // Keep the top/left controls reachable on work areas smaller than the window;
    // never change the user's window dimensions or resize policy.
    (i64::from(origin) + i64::from(available.saturating_sub(extent)) / 2)
        .clamp(i64::from(i32::MIN), i64::from(i32::MAX)) as i32
}

#[cfg(test)]
mod tests {
    use super::{coordinate, fitted_client};
    #[test]
    fn taskbar_offsets_and_negative_monitor_origins() {
        assert_eq!(coordinate(48, 1872, 1100), 434);
        assert_eq!(coordinate(-1920, 1920, 1100), -1510);
        assert_eq!(coordinate(40, 1000, 740), 170);
    }
    #[test]
    fn scaled_physical_dimensions_and_small_work_areas() {
        assert_eq!(coordinate(0, 3840, 2200), 820);
        assert_eq!(coordinate(0, 800, 1100), 0);
        assert_eq!(fitted_client(1230, 1250, 1100), 1080);
        assert_eq!(fitted_client(980, 1020, 820), 780);
        assert_eq!(fitted_client(980, 1020, 1440), 980);
    }
}
