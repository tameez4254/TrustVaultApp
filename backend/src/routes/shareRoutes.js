const express = require('express');
const { z } = require('zod');
const { requireAuth } = require('../middleware/auth');
const { authorizeDocument } = require('../middleware/authorize');
const { validateBody, validateUuidParams } = require('../middleware/validate');
const {
  shareDocument,
  listDocumentShares,
  updateSharePermission,
  revokeShare,
} = require('../services/shareService');

const createShareSchema = z.object({
  recipientEmail: z.string().trim().email('Valid recipient email is required.'),
  permission: z.enum(['view', 'download']),
});

const updateShareSchema = z.object({
  permission: z.enum(['view', 'download']),
});

function createShareRouter() {
  const router = express.Router();

  router.post(
    '/:id/share',
    requireAuth,
    validateUuidParams('id'),
    authorizeDocument('owner_only'),
    validateBody(createShareSchema),
    async (req, res, next) => {
      try {
        const share = await shareDocument({
          document: req.document,
          ownerId: req.user.id,
          recipientEmail: req.validatedBody.recipientEmail,
          permission: req.validatedBody.permission,
        });
        return res.status(201).json({ share });
      } catch (err) {
        return next(err);
      }
    }
  );

  router.get(
    '/:id/shares',
    requireAuth,
    validateUuidParams('id'),
    authorizeDocument('owner_only'),
    async (req, res, next) => {
      try {
        const shares = await listDocumentShares(req.document.id);
        return res.json({ shares });
      } catch (err) {
        return next(err);
      }
    }
  );

  router.patch(
    '/:id/shares/:shareId',
    requireAuth,
    validateUuidParams('id', 'shareId'),
    authorizeDocument('owner_only'),
    validateBody(updateShareSchema),
    async (req, res, next) => {
      try {
        const share = await updateSharePermission({
          document: req.document,
          shareId: req.params.shareId,
          ownerId: req.user.id,
          permission: req.validatedBody.permission,
        });
        return res.json({ share });
      } catch (err) {
        return next(err);
      }
    }
  );

  router.delete(
    '/:id/shares/:shareId',
    requireAuth,
    validateUuidParams('id', 'shareId'),
    authorizeDocument('owner_only'),
    async (req, res, next) => {
      try {
        const share = await revokeShare({
          document: req.document,
          shareId: req.params.shareId,
          ownerId: req.user.id,
        });
        return res.json({ message: 'Access revoked immediately.', share });
      } catch (err) {
        return next(err);
      }
    }
  );

  return router;
}

module.exports = { createShareRouter };
