// Geometry from src-tauri/icons/app.svg. Crop its empty padding, not the mark;
// currentColor supplies the desktop light/dark variation without changing assets.
const chevron = 'M 39.938 90.775 Q 31.000 80.000 45.000 80.000 L 89.000 80.000 Q 103.000 80.000 111.938 90.775 L 240.062 245.225 Q 249.000 256.000 240.062 266.775 L 111.938 421.225 Q 103.000 432.000 89.000 432.000 L 45.000 432.000 Q 31.000 432.000 39.938 421.225 L 168.062 266.775 Q 177.000 256.000 168.062 245.225 Z';
export default function BrandMark() {
  return <svg className="brand-mark" viewBox="36 80 441 352" aria-hidden="true" focusable="false">
    <path fill="currentColor" d={chevron}/><path fill="currentColor" transform="translate(116 0)" d={chevron}/><path fill="#4285F4" transform="translate(232 0)" d={chevron}/>
  </svg>;
}
