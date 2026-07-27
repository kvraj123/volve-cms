'use strict';

/**
 * After an entry is saved, if its media (upload) field has a file, copy that
 * file's URL (which is the S3 URL, via the upload provider) into the entry's
 * plain text URL field. This makes the link visible in the admin AND ensures
 * the Angular frontend (which reads the text URL field) shows the image.
 *
 * Uses strapi.db.query for the write, which does NOT re-trigger lifecycle
 * hooks — so there's no infinite loop.
 */
async function copyMediaUrl(event, mediaField, urlField) {
  const result = event.result;
  if (!result || result.id == null) return;
  const uid = event.model.uid;

  const entry = await strapi.db.query(uid).findOne({
    where: { id: result.id },
    populate: { [mediaField]: true },
  });

  const url = entry && entry[mediaField] && entry[mediaField].url;
  if (url && entry[urlField] !== url) {
    await strapi.db.query(uid).update({
      where: { id: result.id },
      data: { [urlField]: url },
    });
    strapi.log.info(`[image-sync] ${uid} #${result.id}: ${urlField} <- ${url}`);
  }
}

module.exports = { copyMediaUrl };
