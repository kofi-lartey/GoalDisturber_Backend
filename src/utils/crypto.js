import crypto from 'crypto';

export const hash = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const genOtp = () => String(Math.floor(100000 + Math.random() * 900000));
export const genToken = () => crypto.randomUUID();
