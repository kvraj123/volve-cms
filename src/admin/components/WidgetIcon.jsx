import * as React from 'react';

export default function WidgetIcon() {
  return React.createElement(
    'svg',
    { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6 },
    React.createElement('path', { d: 'M4 20V10M10 20V4M16 20v-7M22 20H2', strokeLinecap: 'round' })
  );
}
