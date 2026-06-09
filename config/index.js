require('dotenv').config();
const Joi = require('joi');

const envSchema = Joi.object({
  PORT: Joi.number().default(3003),
  MONGO_URI: Joi.string().default(process.env.MONGO_URI || process.env.DB_URL || ''),
  REDIS_URL: Joi.string().default(`redis://${process.env.REDIS_HOST || '127.0.0.1'}:${process.env.REDIS_PORT || '6379'}`),
  JWT_ACCESS_SECRET: Joi.string().min(12).default(process.env.JWT_ACCESS_SECRET || ''),
  JWT_REFRESH_SECRET: Joi.string().min(12).default(process.env.JWT_REFRESH_SECRET || ''),
  ACCESS_TOKEN_TTL: Joi.string().default(process.env.ACCESS_TOKEN_TTL || '15m'),
  REFRESH_TOKEN_TTL: Joi.string().default(process.env.REFRESH_TOKEN_TTL || '7d'),
  COOKIE_DOMAIN: Joi.string().allow(''),
  COOKIE_SECURE: Joi.boolean().default(false),
  RATE_LIMIT_WINDOW_MS: Joi.number().default(60000),
  RATE_LIMIT_MAX: Joi.number().default(60),
  // Email/SMTP (SendGrid)
  //SENDGRID_SMTP_HOST: Joi.string().allow('').default(process.env.SENDGRID_SMTP_HOST || 'smtp.sendgrid.net'),
  //SENDGRID_SMTP_PORT: Joi.number().default(process.env.SENDGRID_SMTP_PORT || 587),
  //SENDGRID_USERNAME: Joi.string().allow('').default(process.env.SENDGRID_USERNAME || 'apikey'),
  //SENDGRID_PASSWORD: Joi.string().allow('').default(process.env.SENDGRID_PASSWORD),
  //MAIL_FROM: Joi.string().email({ tlds: { allow: false } }).allow('').default(process.env.MAIL_FROM)
}).unknown();

const { value: env, error } = envSchema.validate(process.env);
if (error) {
  throw new Error(`Invalid environment configuration: ${error.message}`);
}

if (!env.MONGO_URI) throw new Error('MONGO_URI/DB_URL is required');
if (!env.JWT_ACCESS_SECRET || !env.JWT_REFRESH_SECRET) throw new Error('JWT secrets missing');

module.exports = {
  env,
};
