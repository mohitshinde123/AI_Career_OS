import mongoose from 'mongoose';
import { env } from './env.js';

mongoose.set('strictQuery', true);

export async function connectDatabase() {
  if (!env.MONGODB_URI) {
    mongoose.set('bufferCommands', false);
    console.warn('MongoDB URI is not configured — running in offline mode.');
    return false;
  }
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  mongoose.set('bufferCommands', false);
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  return true;
}

export function databaseIsReady() {
  return mongoose.connection.readyState === 1;
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}