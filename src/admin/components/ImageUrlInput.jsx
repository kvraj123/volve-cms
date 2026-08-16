import * as React from 'react';
import { useField, useForm } from '@strapi/strapi/admin';

/**
 * Input for the `global::image-url` custom field — the plain-string URL that
 * pairs with each media field (e.g. `image` next to `photo`).
 *
 * Stock Strapi renders these as a bare text box, so an editor can't tell what
 * image an entry actually holds. This shows a thumbnail, a link to open the
 * full file, and a Remove button.
 *
 * **Remove does not touch S3.** It only clears the field value. The backend
 * lifecycle (`src/utils/media-lifecycle.js`) sees the URL emptied on save and
 * only then detaches the media and deletes the object from storage — so
 * clicking Remove and navigating away loses nothing.
 *
 * The stored string is only refreshed server-side after a save, so a freshly
 * uploaded (unsaved) file would otherwise preview as the *old* image. To avoid
 * that we look at the sibling media field in the live form state and prefer its
 * URL when one is present.
 *
 * Plain React + inline styles, matching StatsWidget.jsx — deliberately not
 * coupled to a @strapi/design-system version.
 */

const S = {
  wrap: { display: 'flex', flexDirection: 'column', gap: '6px' },
  label: { fontSize: '12px', fontWeight: 600, color: '#32324d' },
  box: {
    display: 'flex', gap: '12px', alignItems: 'center', padding: '10px',
    border: '1px solid #dcdce4', borderRadius: '4px', background: '#fff',
  },
  thumb: {
    width: '88px', height: '66px', flex: '0 0 auto', borderRadius: '4px',
    objectFit: 'cover', background: '#f6f6f9', border: '1px solid #eaeaef',
  },
  empty: {
    width: '88px', height: '66px', flex: '0 0 auto', borderRadius: '4px',
    display: 'grid', placeItems: 'center', background: '#f6f6f9',
    border: '1px dashed #dcdce4', color: '#8e8ea9', fontSize: '11px',
  },
  meta: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '4px' },
  url: {
    fontSize: '12px', color: '#4945ff', textDecoration: 'none',
    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block',
  },
  none: { fontSize: '12px', color: '#8e8ea9' },
  pending: { fontSize: '11px', color: '#4945ff' },
  btn: {
    alignSelf: 'flex-start', padding: '5px 10px', borderRadius: '4px', cursor: 'pointer',
    border: '1px solid #f5c0b8', background: '#fcecea', color: '#b72b1a',
    fontSize: '12px', fontWeight: 600,
  },
  warn: { fontSize: '12px', color: '#d02b20' },
  hint: { fontSize: '12px', color: '#666687' },
};

/** True for the shape Strapi keeps in form state for a single media field. */
const isMedia = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && typeof v.url === 'string';

const ImageUrlInput = React.forwardRef(function ImageUrlInput(props, ref) {
  const { name, label, hint, required, disabled } = props;
  const field = useField(name);
  const values = useForm('ImageUrlInput', (state) => state.values);
  const onChange = useForm('ImageUrlInput', (state) => state.onChange);

  // Locate the sibling media field (`photo`, `cover`, `heroImage`, …). We need
  // both its URL — so a just-uploaded file previews before the save round-trip —
  // and its key, so Remove can clear the attachment itself.
  const media = React.useMemo(() => {
    for (const key of Object.keys(values || {})) {
      if (key === name) continue;
      if (isMedia(values[key])) return { key, url: values[key].url };
    }
    return null;
  }, [values, name]);

  const pending = media && media.url;
  const saved = field.value || '';
  const src = pending || saved;
  const isPending = !!pending && pending !== saved;
  const [broken, setBroken] = React.useState(false);

  React.useEffect(() => setBroken(false), [src]);

  /**
   * Clear the attachment as well as the URL string.
   *
   * Clearing only the string used to be enough — a backend hook treated a blank
   * string as "remove this image". That was ambiguous and destroyed uploads: a
   * save that both cleared the string and attached a new file deleted the new
   * file. Detaching the media here means removal reaches the server as a plain
   * detach, which is the single deletion path the lifecycle handles.
   */
  const remove = () => {
    const confirmed = window.confirm(
      'Remove this image?\n\n' +
      'It stays in storage until you save the entry. Saving deletes the file permanently.'
    );
    if (!confirmed) return;
    if (media) onChange(media.key, null);
    field.onChange(name, '');
  };

  // No hidden <input> here on purpose: Strapi's Form keeps the value in context,
  // not via DOM serialisation, so a shadow input under the same name would be a
  // second competing source of truth. The ref lands on the wrapper instead.
  return (
    <div style={S.wrap} ref={ref}>
      <span style={S.label}>{label || name}{required ? ' *' : ''}</span>

      <div style={S.box}>
        {src && !broken ? (
          <img src={src} alt="" style={S.thumb} onError={() => setBroken(true)} />
        ) : (
          <div style={S.empty}>{src ? 'unreachable' : 'no image'}</div>
        )}

        <div style={S.meta}>
          {src ? (
            <a style={S.url} href={src} target="_blank" rel="noreferrer" title={src}>{src}</a>
          ) : (
            <span style={S.none}>No image set. Upload one in the media field on this page, then save.</span>
          )}

          {isPending && <span style={S.pending}>New upload — the link updates when you save.</span>}

          {src && !disabled && (
            <button type="button" style={S.btn} onClick={remove}>Remove image</button>
          )}
        </div>
      </div>

      {!saved && !pending && field.initialValue ? (
        <span style={S.warn}>
          Image will be deleted from storage when you save.
        </span>
      ) : (
        hint && <span style={S.hint}>{hint}</span>
      )}
    </div>
  );
});

export default ImageUrlInput;
