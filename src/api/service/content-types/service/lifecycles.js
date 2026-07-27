'use strict';
const { copyMediaUrl } = require('../../../../utils/image-url-sync');
module.exports = {
  async afterCreate(event) { await copyMediaUrl(event, 'heroImage', 'heroImageUrl'); },
  async afterUpdate(event) { await copyMediaUrl(event, 'heroImage', 'heroImageUrl'); },
};
