const Joi = require('joi');

const passwordPolicy = Joi.string()
  .min(8)
  .max(128)
  .pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/)
  .message('Password must include upper, lower, number, and symbol');

const registerSchema = Joi.object({
  email: Joi.string().email().required(),
  password: passwordPolicy.required(),
});

const loginSchema = Joi.object({
    rememberMe: Joi.boolean().optional(),
  email: Joi.string().email().required(),
  password: Joi.string().required(),
  totp: Joi.string().length(6).pattern(/^[0-9]+$/).optional(),
});

const verifyEmailSchema = Joi.object({
  email: Joi.string().email().required(),
  otp: Joi.string().length(6).pattern(/^[0-9]+$/).required(),
});

const verifyOtpSchema = Joi.object({
    email: Joi.string().email().required(),
    purpose: Joi.string().optional(),
  otp: Joi.string().length(6).pattern(/^[0-9]+$/).required(),
});

const changePasswordSchema = Joi.object({
  oldPassword: Joi.string().required(),
  newPassword: passwordPolicy.required(),
});

const requestResetSchema = Joi.object({
  email: Joi.string().email().required(),
});

const verifyResetSchema = Joi.object({
  email: Joi.string().email().required(),
  otp: Joi.string().length(6).pattern(/^[0-9]+$/).required(),
  newPassword: passwordPolicy.required(),
});
const sendOTPSchema = Joi.object({
    email: Joi.string().email().required(),
    purpose: Joi.string().required(),
});

const reactivateSchema = Joi.object({
  email: Joi.string().email().required(),
  otp: Joi.string().length(6).pattern(/^[0-9]+$/).required(),
});


const profileUpdateSchema = Joi.object({
    email: Joi.string().max(120).allow('', null),
    firstName: Joi.string().max(120).allow('', null),
    lastName: Joi.string().max(120).allow('', null),
    phoneNumber: Joi.string().max(40).allow('', null),
    dialCode: Joi.string().max(10).allow('', null),
    country: Joi.string().length(2).allow('', null), // ISO country code, e.g., 'BW'
    address: Joi.string().max(255).allow('', null),
    city: Joi.string().max(100).allow('', null),
    postalCode: Joi.string().max(20).allow('', null),
});


module.exports = {
  registerSchema,
  loginSchema,
  verifyEmailSchema,
  verifyOtpSchema,
  changePasswordSchema,
  requestResetSchema,
  verifyResetSchema,
  reactivateSchema,
  profileUpdateSchema,
    sendOTPSchema
};
