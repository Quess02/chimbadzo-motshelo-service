const mongoose = require('mongoose');
const { env } = require('./index');

async function connectMongo() {
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  mongoose.set('strictQuery', false);
  await mongoose.connect(env.MONGO_URI, { dbName: process.env.MONGO_DB || undefined });
  return mongoose.connection;
}

module.exports = { connectMongo };
