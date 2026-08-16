'use strict';

/**
 * Media lifecycle for the "media field + plain URL string field" pairs used by
 * every content type here (e.g. `photo` + `image`).
 *
 * Two jobs:
 *
 *  1. **Keep the URL string in sync.** The Angular app reads the plain string,
 *     not the media relation, so after every save we copy the uploaded file's
 *     URL (the S3 URL, via the upload provider) into it.
 *
 *  2. **Delete the file from storage when it stops being used — but only once
 *     the save is committed.** Detaching or replacing a media field in the
 *     admin normally just breaks the relation and leaves the object in the S3
 *     bucket forever. Since the Media Library nav link is hidden (see
 *     `src/admin/app.js`) staff have no way to clean those up by hand, so we do
 *     it here.
 *
 * ## Why the before/after split
 *
 * `beforeUpdate` still sees the row as it is on disk; `afterUpdate` sees it as
 * it was saved. So we capture the *old* file id in `before*` and only act in
 * `after*`, once Strapi has committed. That is what makes "the old image is
 * deleted when I press Save, not when I press Remove" true — press Remove and
 * navigate away and nothing is lost.
 *
 * ## The two remove paths
 *
 * Both converge here:
 *   - the media widget's native ✕ → the relation is gone in `afterUpdate`
 *   - the "Remove image" button on the URL field (the `global::image-url`
 *     custom field) → the string is emptied while the relation is untouched,
 *     which we read as an explicit "remove this image" and act on.
 *
 * ## Safety
 *
 * Deleting from S3 cannot be undone, so before removing anything we check the
 * file isn't still referenced by another entry, and every delete is wrapped so
 * a storage failure can never fail an editor's save.
 *
 * Writes use `strapi.db.query`, which does NOT re-trigger lifecycle hooks — so
 * there's no infinite loop.
 */

/**
 * Pull `{ fileId, fileUrl, url }` for the entry currently on disk.
 *
 * Takes the whole `where` clause rather than an id: in the before* hooks it is
 * whatever Strapi is about to act on (`{ id }` or `{ documentId }` depending on
 * the path taken), and guessing the key wrong would silently skip the capture —
 * which would look like "replacing an image never deletes the old one".
 */
async function readCurrent(uid, where, mediaField, urlField) {
  if (!where || typeof where !== 'object' || Object.keys(where).length === 0) return null;
  const entry = await strapi.db.query(uid).findOne({
    where,
    populate: { [mediaField]: true },
  });
  if (!entry) return null;
  const media = entry[mediaField];
  return {
    fileId: media && media.id != null ? media.id : null,
    fileUrl: (media && media.url) || null,
    url: entry[urlField] || '',
  };
}

/**
 * Delete an uploaded file from the provider (S3) and the DB — unless another
 * entry still points at it.
 *
 * `upload.remove()` deletes the original *and* every generated format
 * (thumbnail/small/medium/large) through the configured provider, then drops
 * the row.
 */
async function deleteFile(fileId, reason) {
  if (fileId == null) return;
  try {
    const uploadService = strapi.plugin('upload').service('upload');
    const file = await uploadService.findOne(fileId, { related: true });
    if (!file) return;

    // Same upload can legitimately be reused across entries. `related` is the
    // polymorphic back-reference; anything left in it means someone still needs
    // this file, so leave it alone.
    if (Array.isArray(file.related) && file.related.length > 0) {
      strapi.log.info(
        `[media] keeping file #${fileId} (${file.name}) — still used by ${file.related.length} other entr${file.related.length === 1 ? 'y' : 'ies'}`
      );
      return;
    }

    await uploadService.remove(file);
    strapi.log.info(`[media] deleted file #${fileId} (${file.name}) from storage — ${reason}`);
  } catch (err) {
    // Never let a storage hiccup fail the editor's save.
    strapi.log.warn(`[media] could not delete file #${fileId}: ${err && err.message}`);
  }
}

/** Point the entry's URL string at `url` (or clear it) without re-firing hooks. */
async function writeUrl(uid, id, urlField, url) {
  await strapi.db.query(uid).update({ where: { id }, data: { [urlField]: url } });
}

/**
 * Build the four lifecycle hooks for one media/URL field pair.
 *
 *   module.exports = mediaLifecycle('photo', 'image');
 */
function mediaLifecycle(mediaField, urlField) {
  return {
    // --- create: nothing to clean up, just sync the URL ---
    async afterCreate(event) {
      const { result, model } = event;
      if (!result || result.id == null) return;
      const now = await readCurrent(model.uid, { id: result.id }, mediaField, urlField);
      if (!now) return;
      if (now.fileUrl && now.url !== now.fileUrl) {
        await writeUrl(model.uid, result.id, urlField, now.fileUrl);
        strapi.log.info(`[media] ${model.uid} #${result.id}: ${urlField} <- ${now.fileUrl}`);
      }
    },

    // --- update: remember which file was attached before the save lands ---
    async beforeUpdate(event) {
      const where = event.params && event.params.where;
      const prev = await readCurrent(event.model.uid, where, mediaField, urlField);
      if (!prev) return;
      event.state = event.state || {};
      event.state.volvePrev = prev;
    },

    /**
     * The ONLY thing that deletes a file is the media relation changing.
     *
     * There used to be a second trigger — "URL string was blanked while media is
     * still attached" — driven by the Remove button on the URL field. It deleted
     * whatever was attached *after* the save, which meant a save that both
     * cleared the string and uploaded a replacement destroyed the new upload.
     * The Remove button now clears the media field itself (see
     * `src/admin/components/ImageUrlInput.jsx`), so removal arrives here as an
     * ordinary detach and there is exactly one deletion path to reason about.
     */
    async afterUpdate(event) {
      const { result, model, state } = event;
      if (!result || result.id == null) return;
      const uid = model.uid;
      const id = result.id;
      const prev = (state && state.volvePrev) || { fileId: null, fileUrl: null, url: '' };

      const now = await readCurrent(uid, { id }, mediaField, urlField);
      if (!now) return;

      // Media replaced or detached → the file that was there is now an orphan.
      if (prev.fileId != null && prev.fileId !== now.fileId) {
        if (now.fileId == null) {
          // Detached outright: the URL string described that file, so it goes too.
          await writeUrl(uid, id, urlField, '');
          strapi.log.info(`[media] ${uid} #${id}: ${urlField} <- (cleared)`);
        }
        await deleteFile(
          prev.fileId,
          `${now.fileId == null ? 'removed from' : 'replaced on'} ${uid} #${id}`
        );
      }

      // Point the URL string at whatever is attached now.
      //
      // This only ever writes a REAL url — it must never blank one. An entry can
      // legitimately carry a hand-typed URL with no media attached (every seeded
      // row does), and an earlier version of this cleared exactly those on any
      // unrelated save, silently wiping the field.
      if (now.fileUrl && now.url !== now.fileUrl) {
        await writeUrl(uid, id, urlField, now.fileUrl);
        strapi.log.info(`[media] ${uid} #${id}: ${urlField} <- ${now.fileUrl}`);
      }
    },

    // --- delete: don't strand the photo when the entry goes ---
    async beforeDelete(event) {
      const where = event.params && event.params.where;
      const prev = await readCurrent(event.model.uid, where, mediaField, urlField);
      if (prev) {
        event.state = event.state || {};
        event.state.volvePrev = prev;
      }
    },

    async afterDelete(event) {
      const prev = event.state && event.state.volvePrev;
      if (prev && prev.fileId != null) {
        await deleteFile(prev.fileId, `entry deleted from ${event.model.uid}`);
      }
    },
  };
}

module.exports = { mediaLifecycle, deleteFile };
