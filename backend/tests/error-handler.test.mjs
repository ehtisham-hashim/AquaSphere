// backend/tests/error-handler.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';

import { errorHandler } from '../src/middlewares/error.middleware.js';
import { ApiError } from '../src/utils/ApiError.js';
import cloudinary from '../src/config/cloudinary.js';
import { uploadImage } from '../src/utils/cloudinaryUpload.js';

const UNAVAILABLE = 'The system is temporarily unavailable. Please try again in a few minutes.';
const HIDDEN = 'An unexpected system error occurred. Please try again or contact support.';

const handle = (t, err) => {
  t.mock.method(console, 'error', () => {});
  const sent = {};
  const res = { status(code) { sent.status = code; return this; }, json(body) { sent.body = body; return this; } };
  errorHandler(err, { method: 'POST', originalUrl: '/test' }, res, () => {});
  return sent;
};

test('messages written by the app reach the user word for word', (t) => {
  for (const message of [
    'Cannot deliver an order that has been cancelled.',
    'Purchase must contain at least one item',
    'Insufficient stock at FACTORY (Available: 5, Requested: 9)',
    'Insufficient raw materials: Flat Cap (needs 10)'
  ]) {
    const { status, body } = handle(t, new ApiError(400, message));
    assert.equal(status, 400);
    assert.equal(body.message, message);
  }
});

test('technical details of unplanned errors stay hidden', (t) => {
  for (const message of [
    'Invalid `prisma.aquasphereOrder.findMany()` invocation: ...',
    'insert or update violates foreign key constraint: "orders_customer_id_fkey"',
    'SELECT * FROM users',
    "Cannot read properties of undefined (reading 'map')",
    ''
  ]) {
    const { status, body } = handle(t, new Error(message));
    assert.equal(status, 500);
    assert.equal(body.message, HIDDEN);
  }
  const prismaError = Object.assign(new Error('column "users.password_hash" does not exist'), { name: 'PrismaClientKnownRequestError', code: 'P2022' });
  assert.equal(handle(t, prismaError).body.message, HIDDEN);
  // Node lists the address of every failed connection attempt in "errors"
  const connectionError = new AggregateError([Object.assign(new Error('connect'), { address: '10.0.0.5' })], '');
  assert.deepEqual(handle(t, connectionError).body, { success: false, status: 500, message: HIDDEN, errors: [] });
});

test('a database that is down, full or too slow says the system is unavailable', (t) => {
  const failures = [
    ...['P1001', 'P1017', 'P2024', 'P2028', 'P2037'].map((code) => Object.assign(new Error('x'), { name: 'PrismaClientKnownRequestError', code })),
    Object.assign(new Error('x'), { name: 'PrismaClientInitializationError' }),
    new Error('timeout exceeded when trying to connect'),
    new Error('Connection terminated due to connection timeout')
  ];
  for (const err of failures) {
    const { status, body } = handle(t, err);
    assert.equal(status, 503, err.code || err.message);
    assert.equal(body.message, UNAVAILABLE);
  }
});

test('known database errors and safe Express errors keep their own message', (t) => {
  const prismaError = (code) => Object.assign(new Error('x'), { name: 'PrismaClientKnownRequestError', code });
  assert.equal(handle(t, prismaError('P2002')).status, 409);
  assert.equal(handle(t, prismaError('P2025')).status, 404);
  const tooLarge = Object.assign(new Error('request entity too large'), { status: 413, expose: true });
  assert.deepEqual([handle(t, tooLarge).status, handle(t, tooLarge).body.message], [413, 'request entity too large']);
});

test('a failed image upload does not show the storage service error', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(cloudinary.uploader, 'upload_stream', (_options, done) => {
    done({ message: 'Invalid api_key 12345' });
    return new Writable({ write: (_chunk, _encoding, next) => next() });
  });
  const file = { buffer: Buffer.from('x'), mimetype: 'image/png' };
  await assert.rejects(uploadImage(file, 'receipts'), { statusCode: 502, message: 'The image could not be uploaded. Please try again.' });
  await assert.rejects(uploadImage({ ...file, mimetype: 'image/heic' }, 'receipts'), { statusCode: 400, message: /Unsupported file type "image\/heic"/ });
});
