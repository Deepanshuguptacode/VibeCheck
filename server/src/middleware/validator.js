const { z } = require('zod');

/**
 * Zod validation middleware factory
 * @param {z.ZodSchema} schema - Zod schema to validate against
 * @param {'body'|'query'|'params'} source - Request property to validate
 */
const validate = (schema, source = 'body') => {
  return (req, res, next) => {
    try {
      const result = schema.safeParse(req[source]);
      if (!result.success) {
        const errors = result.error.errors.map((e) => ({
          field: e.path.join('.'),
          message: e.message,
        }));
        return res.status(400).json({ error: 'Validation failed', details: errors });
      }
      req[source] = result.data;
      next();
    } catch (error) {
      return res.status(400).json({ error: 'Invalid request data' });
    }
  };
};

// ── Validation Schemas ──

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

const adminCreateSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(2).max(100),
  role: z.enum(['welfare_officer', 'counselor', 'super_admin']),
  collegeId: z.string().min(1),
  setupKey: z.string().optional(),
});

const crisisResolveSchema = z.object({
  resolutionNotes: z.string().min(5).max(2000),
});

const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  status: z.enum(['open', 'acknowledged', 'in_progress', 'resolved', 'false_positive']).optional(),
});

module.exports = {
  validate,
  loginSchema,
  adminCreateSchema,
  crisisResolveSchema,
  paginationSchema,
};
