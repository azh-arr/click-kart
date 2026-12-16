import crypto from 'node:crypto';
import { Router } from 'express';
import {
  type AuthenticatedRequest,
  generateId,
  hashPassword,
  rateLimit,
  requireAuth,
  signSessionToken,
  verifyPassword,
} from '../auth.ts';
import { db } from '../db.ts';

export const authRouter = Router();

function getSellerForUser(userId: string) {
  const s = db.prepare('SELECT * FROM sellers WHERE user_id = ?').get(userId) as
    | {
        id: string;
        user_id: string;
        store_name: string;
        slug: string;
        description: string;
        gstin: string;
        status: 'pending' | 'approved' | 'suspended';
        commission_rate: number;
        rating: number;
        total_sales: number;
        created_at: number;
      }
    | undefined;
  if (!s) return null;
  return {
    id: s.id,
    userId: s.user_id,
    storeName: s.store_name,
    slug: s.slug,
    description: s.description,
    gstin: s.gstin,
    status: s.status,
    commissionRate: s.commission_rate,
    rating: s.rating,
    totalSales: s.total_sales,
    createdAt: s.created_at,
  };
}

function formatUserRow(row: {
  id: string;
  name: string;
  email: string;
  role: 'customer' | 'seller' | 'admin';
  email_verified: number;
  auth_provider: string;
  phone: string | null;
  created_at: number;
}) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    emailVerified: row.email_verified === 1,
    authProvider: row.auth_provider,
    phone: row.phone || '',
    createdAt: row.created_at,
    seller: getSellerForUser(row.id),
  };
}

authRouter.get('/status', (_req, res) => {
  const adminCount = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin'").get() as { c: number };
  const hasEnvAdminPasscode = Boolean(process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim());
  const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim() || null;
  const razorpayKeyId = process.env.RAZORPAY_KEY_ID?.trim() || null;
  const razorpaySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || null;

  res.json({
    adminClaimed: adminCount.c > 0,
    hasEnvAdminPasscode,
    googleAuthConfigured: Boolean(googleClientId),
    googleClientId,
    razorpayConfigured: Boolean(razorpayKeyId && razorpaySecret),
    razorpayKeyId,
  });
});

// First-run inline admin setup/claim or env passcode admin sign-in
authRouter.post('/admin-claim', rateLimit(10, 60_000), (req, res) => {
  const { name, email, password, passcode } = req.body as {
    name?: string;
    email?: string;
    password?: string;
    passcode?: string;
  };

  const envPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
  const existingAdminCount = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin'").get() as { c: number };

  if (envPasscode) {
    const provided = (passcode || password || '').trim();
    const a = Buffer.from(provided);
    const b = Buffer.from(envPasscode);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(401).json({ error: 'Invalid admin bootstrap passcode.' });
      return;
    }
    const cleanEmail = (email || 'admin@clickkart.local').trim().toLowerCase();
    let adminRow = db.prepare("SELECT * FROM users WHERE role = 'admin' LIMIT 1").get() as any;
    if (!adminRow) {
      const id = generateId('usr_adm');
      const now = Date.now();
      db.prepare(
        `INSERT INTO users (id, name, email, password_hash, role, email_verified, auth_provider, created_at)
         VALUES (?, ?, ?, ?, 'admin', 1, 'email', ?)`
      ).run(id, (name || 'ClickKart Admin').trim().slice(0, 80), cleanEmail, hashPassword(envPasscode), now);
      adminRow = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    }
    const token = signSessionToken({ uid: adminRow.id, role: 'admin', email: adminRow.email });
    res.json({ token, user: formatUserRow(adminRow) });
    return;
  }

  // No env passcode: allow one-time atomic claim if no admin exists yet
  if (existingAdminCount.c > 0) {
    res.status(409).json({ error: 'Admin account has already been claimed. Please sign in with your admin credentials.' });
    return;
  }

  if (!email || typeof email !== 'string' || !email.includes('@')) {
    res.status(400).json({ error: 'A valid admin email address is required.' });
    return;
  }
  if (!password || typeof password !== 'string' || password.length < 8) {
    res.status(400).json({ error: 'Admin password must be at least 8 characters.' });
    return;
  }

  const cleanEmail = email.trim().toLowerCase();
  const existingEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (existingEmail) {
    res.status(409).json({ error: 'This email is already registered as a customer or seller.' });
    return;
  }

  const id = generateId('usr_adm');
  const now = Date.now();
  const cleanName = (name || 'ClickKart Administrator').trim().slice(0, 80);
  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, role, email_verified, auth_provider, created_at)
     VALUES (?, ?, ?, ?, 'admin', 1, 'email', ?)`
  ).run(id, cleanName, cleanEmail, hashPassword(password), now);

  const created = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as any;
  const token = signSessionToken({ uid: created.id, role: 'admin', email: created.email });
  res.status(201).json({ token, user: formatUserRow(created) });
});

authRouter.post('/register', rateLimit(15, 60_000), (req, res) => {
  const { name, email, password, phone, accountType, storeName, storeDescription, gstin } = req.body as {
    name?: string;
    email?: string;
    password?: string;
    phone?: string;
    accountType?: 'customer' | 'seller';
    storeName?: string;
    storeDescription?: string;
    gstin?: string;
  };

  if (!name || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
    res.status(400).json({ error: 'Please provide a valid full name (2–80 characters).' });
    return;
  }
  if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }
  if (!password || typeof password !== 'string' || password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
    return;
  }

  const cleanEmail = email.trim().toLowerCase();
  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (exists) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  // Strictly block admin self-registration
  const role: 'customer' | 'seller' = accountType === 'seller' ? 'seller' : 'customer';
  if (role === 'seller' && (!storeName || storeName.trim().length < 2)) {
    res.status(400).json({ error: 'Store name is required for seller registration.' });
    return;
  }

  const userId = generateId('usr');
  const verificationToken = crypto.randomInt(100000, 999999).toString();
  const now = Date.now();

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, role, email_verified, verification_token, auth_provider, phone, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, 'email', ?, ?)`
    ).run(
      userId,
      name.trim(),
      cleanEmail,
      hashPassword(password),
      role,
      verificationToken,
      typeof phone === 'string' ? phone.trim().slice(0, 24) : '',
      now
    );

    if (role === 'seller') {
      const sellerId = generateId('sel');
      const cleanStore = storeName!.trim().slice(0, 80);
      const slug = `${cleanStore.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${crypto.randomBytes(2).toString('hex')}`;
      db.prepare(
        `INSERT INTO sellers (id, user_id, store_name, slug, description, gstin, status, commission_rate, rating, total_sales, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'pending', 10.0, 5.0, 0, ?)`
      ).run(
        sellerId,
        userId,
        cleanStore,
        slug,
        (storeDescription || '').trim().slice(0, 400),
        (gstin || '').trim().slice(0, 20),
        now
      );
    }

    db.prepare(
      `INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at)
       VALUES (?, ?, ?, ?, 'promo', 0, ?)`
    ).run(
      generateId('notif'),
      userId,
      'Welcome to ClickKart',
      role === 'seller'
        ? 'Your seller application is pending admin approval. Verify your email to finish onboarding.'
        : 'Verify your email address to unlock instant checkout and order updates.',
      now
    );

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as any;
  const token = signSessionToken({ uid: userRow.id, role: userRow.role, email: userRow.email });

  res.status(201).json({
    token,
    user: formatUserRow(userRow),
    devVerificationCode: verificationToken,
    verificationNote: 'Development verification preview (configure SMTP credentials in production to email verification codes).',
  });
});

authRouter.post('/verify-email', requireAuth, (req: AuthenticatedRequest, res) => {
  const { code } = req.body as { code?: string };
  if (!code || typeof code !== 'string') {
    res.status(400).json({ error: 'Verification code is required.' });
    return;
  }
  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUser!.id) as any;
  if (!userRow) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (userRow.email_verified === 1) {
    res.json({ user: formatUserRow(userRow) });
    return;
  }
  if (userRow.verification_token !== code.trim()) {
    res.status(400).json({ error: 'Invalid verification code.' });
    return;
  }
  db.prepare('UPDATE users SET email_verified = 1, verification_token = NULL WHERE id = ?').run(userRow.id);
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userRow.id) as any;
  res.json({ user: formatUserRow(updated) });
});

authRouter.post('/resend-verification', requireAuth, (req: AuthenticatedRequest, res) => {
  const code = crypto.randomInt(100000, 999999).toString();
  db.prepare('UPDATE users SET verification_token = ? WHERE id = ?').run(code, req.authUser!.id);
  res.json({
    devVerificationCode: code,
    verificationNote: 'Development verification preview (configure SMTP credentials in production).',
  });
});

authRouter.post('/login', rateLimit(20, 60_000), (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }
  const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase()) as any;
  if (!userRow || !userRow.password_hash || !verifyPassword(password, userRow.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  const token = signSessionToken({ uid: userRow.id, role: userRow.role, email: userRow.email });
  res.json({ token, user: formatUserRow(userRow) });
});

// Clearly labelled development demo login ONLY for sample customer/seller accounts (never admin)
authRouter.post('/demo-login', rateLimit(20, 60_000), (req, res) => {
  const { demoType } = req.body as { demoType?: 'customer' | 'seller' };
  const targetEmail =
    demoType === 'seller' ? 'seller.tech@clickkart.demo' : 'customer@clickkart.demo';
  const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(targetEmail) as any;
  if (!userRow || userRow.role === 'admin') {
    res.status(404).json({ error: 'Demo account unavailable.' });
    return;
  }
  const token = signSessionToken({ uid: userRow.id, role: userRow.role, email: userRow.email });
  res.json({ token, user: formatUserRow(userRow), isDemoSession: true });
});

// Live Google Sign-In verification (only active when GOOGLE_CLIENT_ID is configured in env)
authRouter.post('/google', rateLimit(15, 60_000), async (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!clientId) {
    res.status(501).json({
      error: 'Google Sign-In requires GOOGLE_CLIENT_ID to be configured on the server.',
    });
    return;
  }
  const { idToken } = req.body as { idToken?: string };
  if (!idToken || typeof idToken !== 'string') {
    res.status(400).json({ error: 'Google ID token is required.' });
    return;
  }
  try {
    const verifyRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
    );
    if (!verifyRes.ok) {
      res.status(401).json({ error: 'Google token verification failed.' });
      return;
    }
    const info = (await verifyRes.json()) as {
      aud?: string;
      email?: string;
      email_verified?: string;
      name?: string;
    };
    if (info.aud !== clientId || !info.email || info.email_verified !== 'true') {
      res.status(401).json({ error: 'Google token audience or email verification mismatch.' });
      return;
    }
    const cleanEmail = info.email.toLowerCase();
    let userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail) as any;
    if (!userRow) {
      const id = generateId('usr');
      db.prepare(
        `INSERT INTO users (id, name, email, role, email_verified, auth_provider, created_at)
         VALUES (?, ?, ?, 'customer', 1, 'google', ?)`
      ).run(id, (info.name || cleanEmail.split('@')[0]).slice(0, 80), cleanEmail, Date.now());
      userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    }
    const token = signSessionToken({ uid: userRow.id, role: userRow.role, email: userRow.email });
    res.json({ token, user: formatUserRow(userRow) });
  } catch {
    res.status(500).json({ error: 'Unable to verify Google Sign-In token.' });
  }
});

authRouter.post('/forgot-password', rateLimit(10, 60_000), (req, res) => {
  const { email } = req.body as { email?: string };
  if (!email || typeof email !== 'string') {
    res.status(400).json({ error: 'Email address is required.' });
    return;
  }
  const userRow = db.prepare('SELECT id FROM users WHERE email = ?').get(email.trim().toLowerCase()) as
    | { id: string }
    | undefined;
  if (!userRow) {
    res.json({ message: 'If an account matches that email, a password reset code has been generated.' });
    return;
  }
  const resetCode = crypto.randomInt(100000, 999999).toString();
  const expires = Date.now() + 15 * 60_000;
  db.prepare('UPDATE users SET reset_token = ?, reset_expires = ? WHERE id = ?').run(resetCode, expires, userRow.id);
  res.json({
    message: 'Password reset code generated.',
    devResetCode: resetCode,
    note: 'Development reset preview (configure SMTP in production to email reset codes).',
  });
});

authRouter.post('/reset-password', rateLimit(10, 60_000), (req, res) => {
  const { email, code, newPassword } = req.body as {
    email?: string;
    code?: string;
    newPassword?: string;
  };
  if (!email || !code || !newPassword || newPassword.length < 8) {
    res.status(400).json({ error: 'Valid email, reset code, and new password (min 8 chars) are required.' });
    return;
  }
  const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase()) as any;
  if (
    !userRow ||
    userRow.reset_token !== code.trim() ||
    !userRow.reset_expires ||
    Date.now() > userRow.reset_expires
  ) {
    res.status(400).json({ error: 'Invalid or expired password reset code.' });
    return;
  }
  db.prepare('UPDATE users SET password_hash = ?, reset_token = NULL, reset_expires = NULL WHERE id = ?').run(
    hashPassword(newPassword),
    userRow.id
  );
  res.json({ message: 'Password updated successfully. You can now sign in.' });
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUser!.id) as any;
  if (!userRow) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ user: formatUserRow(userRow) });
});

authRouter.patch('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const { name, phone, currentPassword, newPassword } = req.body as {
    name?: string;
    phone?: string;
    currentPassword?: string;
    newPassword?: string;
  };
  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUser!.id) as any;
  if (!userRow) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const nextName = typeof name === 'string' && name.trim().length >= 2 ? name.trim().slice(0, 80) : userRow.name;
  const nextPhone = typeof phone === 'string' ? phone.trim().slice(0, 24) : userRow.phone;

  if (newPassword) {
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }
    if (userRow.password_hash && (!currentPassword || !verifyPassword(currentPassword, userRow.password_hash))) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    db.prepare('UPDATE users SET name = ?, phone = ?, password_hash = ? WHERE id = ?').run(
      nextName,
      nextPhone,
      hashPassword(newPassword),
      userRow.id
    );
  } else {
    db.prepare('UPDATE users SET name = ?, phone = ? WHERE id = ?').run(nextName, nextPhone, userRow.id);
  }

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userRow.id) as any;
  res.json({ user: formatUserRow(updated) });
});

// Addresses CRUD
authRouter.get('/addresses', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC')
    .all(req.authUser!.id) as any[];
  res.json({
    addresses: rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      fullName: r.full_name,
      phone: r.phone,
      line1: r.line1,
      line2: r.line2,
      city: r.city,
      state: r.state,
      postalCode: r.postal_code,
      label: r.label,
      isDefault: r.is_default === 1,
      createdAt: r.created_at,
    })),
  });
});

authRouter.post('/addresses', requireAuth, (req: AuthenticatedRequest, res) => {
  const { fullName, phone, line1, line2, city, state, postalCode, label, isDefault } = req.body as Record<string, any>;
  if (!fullName || !phone || !line1 || !city || !state || !postalCode) {
    res.status(400).json({ error: 'All required address fields must be provided.' });
    return;
  }
  const id = generateId('addr');
  const now = Date.now();
  const existingCount = db
    .prepare('SELECT COUNT(*) as c FROM addresses WHERE user_id = ?')
    .get(req.authUser!.id) as { c: number };
  const makeDefault = isDefault === true || existingCount.c === 0 ? 1 : 0;

  db.exec('BEGIN IMMEDIATE');
  try {
    if (makeDefault === 1) {
      db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(req.authUser!.id);
    }
    db.prepare(
      `INSERT INTO addresses (id, user_id, full_name, phone, line1, line2, city, state, postal_code, label, is_default, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      req.authUser!.id,
      String(fullName).trim().slice(0, 80),
      String(phone).trim().slice(0, 24),
      String(line1).trim().slice(0, 160),
      String(line2 || '').trim().slice(0, 160),
      String(city).trim().slice(0, 60),
      String(state).trim().slice(0, 60),
      String(postalCode).trim().slice(0, 16),
      String(label || 'Home').trim().slice(0, 24),
      makeDefault,
      now
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const created = db.prepare('SELECT * FROM addresses WHERE id = ?').get(id) as any;
  res.status(201).json({
    address: {
      id: created.id,
      userId: created.user_id,
      fullName: created.full_name,
      phone: created.phone,
      line1: created.line1,
      line2: created.line2,
      city: created.city,
      state: created.state,
      postalCode: created.postal_code,
      label: created.label,
      isDefault: created.is_default === 1,
      createdAt: created.created_at,
    },
  });
});

authRouter.patch('/addresses/:id/default', requireAuth, (req: AuthenticatedRequest, res) => {
  const addr = db
    .prepare('SELECT id FROM addresses WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.authUser!.id);
  if (!addr) {
    res.status(404).json({ error: 'Address not found.' });
    return;
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(req.authUser!.id);
    db.prepare('UPDATE addresses SET is_default = 1 WHERE id = ? AND user_id = ?').run(req.params.id, req.authUser!.id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  res.json({ ok: true });
});

authRouter.delete('/addresses/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const info = db
    .prepare('DELETE FROM addresses WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.authUser!.id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Address not found.' });
    return;
  }
  res.json({ ok: true });
});

// Notifications
authRouter.get('/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
    .all(req.authUser!.id) as any[];
  res.json({
    notifications: rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      title: r.title,
      message: r.message,
      type: r.type,
      isRead: r.is_read === 1,
      link: r.link || undefined,
      createdAt: r.created_at,
    })),
  });
});

authRouter.post('/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.authUser!.id);
  res.json({ ok: true });
});
