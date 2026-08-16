import * as React from 'react';

/** Icon for the `global::image-url` custom field in the content-type builder. */
export default function ImageIcon() {
  return React.createElement(
    'svg',
    { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6 },
    React.createElement('rect', { x: 3, y: 4, width: 18, height: 16, rx: 2 }),
    React.createElement('circle', { cx: 8.5, cy: 9.5, r: 1.6 }),
    React.createElement('path', { d: 'm4 17 4.5-4.5L12 16l3.5-3.5L20 17', strokeLinecap: 'round', strokeLinejoin: 'round' })
  );
}
