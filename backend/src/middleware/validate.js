const { z } = require('zod');

const uuidParamSchema = z.string().uuid('Invalid resource identifier format.');

function validateBody(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Validation failed.',
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }
    req.validatedBody = parsed.data;
    return next();
  };
}

function validateUuidParams(...paramNames) {
  return (req, res, next) => {
    for (const name of paramNames) {
      const val = req.params[name];
      const parsed = uuidParamSchema.safeParse(val);
      if (!parsed.success) {
        return res.status(400).json({ error: `Invalid ${name} parameter.` });
      }
    }
    return next();
  };
}

module.exports = {
  validateBody,
  validateUuidParams,
};
