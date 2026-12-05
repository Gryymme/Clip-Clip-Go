import pen from './brushes/pen.svg?url';
import marker from './brushes/marker.svg?url';
import highlighter from './brushes/highlighter.svg?url';
import type {Brush} from './drawingModel';

export const brushArt = {
  pen:{url:pen,hotspot:[4,20]},
  marker:{url:marker,hotspot:[4,19]},
  highlighter:{url:highlighter,hotspot:[6,20]},
} as const;

export function brushCursor(brush:Brush) {
  const {url,hotspot:[x,y]} = brushArt[brush];
  return 'url("' + url + '") ' + x + ' ' + y + ', crosshair';
}
