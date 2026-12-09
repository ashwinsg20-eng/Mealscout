import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const importLogSchema = new Schema(
  {
    adminId: { type: Schema.Types.ObjectId, ref: 'User' },
    fileName: String,
    format: { type: String, enum: ['csv', 'json'] },
    dataType: String,
    dryRun: Boolean,
    totalRows: Number,
    accepted: Number,
    rejected: Number,
    duplicates: Number,
    created: Schema.Types.Mixed,
    rejects: { type: [Schema.Types.Mixed], default: [] },
  },
  { timestamps: true },
);
export const ImportLog = model('ImportLog', importLogSchema);

const auditLogSchema = new Schema(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    action: { type: String, required: true, index: true },
    category: { type: String, enum: ['auth', 'security', 'admin', 'data', 'integration'], default: 'admin' },
    target: String,
    ip: String,
    userAgent: String,
    details: Schema.Types.Mixed,
  },
  { timestamps: true },
);
auditLogSchema.index({ createdAt: -1 });
export const AuditLog = model('AuditLog', auditLogSchema);

export async function audit(req, action, { category = 'admin', target, details } = {}) {
  try {
    await AuditLog.create({
      actorId: req?.user?._id ?? null,
      action,
      category,
      target,
      ip: req?.ip,
      userAgent: req?.get?.('user-agent')?.slice(0, 300),
      details,
    });
  } catch (e) {
    console.error('audit log failed', e.message);
  }
}
