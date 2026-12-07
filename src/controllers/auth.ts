// src/controllers/authController.ts
import { Request, Response } from "express";
import { z } from "zod";
import bcrypt from "bcrypt";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import User from "../models/User";
import {
  sendPasswordResetEmail,
  sendVerificationEmail,
} from "../util/email";
import {
  insertDefaultCategories,
  insertDefaultTransactions,
} from "../util/defaultData";

const passwordSchema = z
  .string()
  .min(8, { message: "Password must be at least 8 characters long" })
  .regex(/(?=.*[a-zA-Z])(?=.*\d)/, {
    message: "Password must contain at least one letter and one number",
  });

const registrationSchema = z.object({
  username: z
    .string()
    .min(3, { message: "Username must be at least 3 characters long" })
    .max(20, { message: "Username must be at most 20 characters long" }),
  email: z.string().email({ message: "Invalid email format" }),
  password: passwordSchema,
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email({ message: "Invalid email format" }),
});

const resetPasswordSchema = z.object({
  token: z.string().min(1, { message: "Reset token is required" }),
  password: passwordSchema,
});

const tokenSchema = z.object({
  token: z.string().min(1, { message: "Token is required" }),
});

const RESET_TOKEN_TTL_MINUTES = (() => {
  const parsed = Number(process.env.PASSWORD_RESET_TTL_MINUTES);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 60;
})();

const EMAIL_VERIFICATION_TTL_MINUTES = (() => {
  const parsed = Number(process.env.EMAIL_VERIFICATION_TTL_MINUTES);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1440;
})();

const hashToken = (token: string): string =>
  crypto.createHash("sha256").update(token).digest("hex");

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const findUserByEmail = (email: string) =>
  User.findOne({
    email: { $regex: new RegExp(`^${escapeRegex(email)}$`, "i") },
  });

const FORGOT_PASSWORD_MESSAGE =
  "If an account with that email exists, a password reset link has been sent.";

const RESEND_VERIFICATION_MESSAGE =
  "If an account with that email exists and is not verified, a verification link has been sent.";

const register = async (req: Request, res: Response) => {
  try {
    const { username, email, password } = registrationSchema.parse(req.body);

    const isEmailAvailable = !(await User.findOne({ email }));
    const isUsernameAvailable = !(await User.findOne({ username }));

    if (!isUsernameAvailable) {
      console.log("\nUsername not available on registration 🚫");
      return res.status(402).json("Username not available on registration 🚫");
    }
    if (!isEmailAvailable) {
      console.log("\nEmail not available on registration 🚫");
      return res.status(403).json("Email not available on registration 🚫");
    }

    const hash = bcrypt.hashSync(password, 10);
    const defaultCategoryIds = await insertDefaultCategories();

    const user = new User({
      username,
      email,
      password: hash,
      categories: defaultCategoryIds,
    });

    await user.save();

    await insertDefaultTransactions(user._id.toString());

    const verificationToken = crypto.randomBytes(32).toString("hex");
    user.emailVerificationTokenHash = hashToken(verificationToken);
    user.emailVerificationExpiresAt = new Date(
      Date.now() + EMAIL_VERIFICATION_TTL_MINUTES * 60 * 1000
    );
    await user.save();

    let emailVerificationSent = true;
    try {
      await sendVerificationEmail({
        to: user.email,
        username: user.username,
        token: verificationToken,
        expiresInMinutes: EMAIL_VERIFICATION_TTL_MINUTES,
      });
    } catch (emailError) {
      emailVerificationSent = false;
      console.error("Error sending verification email:", emailError);
    }

    return res.status(200).json({
      success: true,
      emailVerificationSent,
      user,
    });
  } catch (error) {
      if (error instanceof z.ZodError) {
      const errors = error.issues.map((e) => e.message).join(", ");
      console.log("\nValidation error on registration 🚫:", errors);
      return res.status(400).json(errors);
    }

    console.error("\nUnexpected error on registration:", error);
    return res.status(500).json("An unexpected error occurred 🚫");
  }
};

const login = async (req: Request, res: Response) => {
  const { username, password } = req.body;
  const user = await User.findOne({ username: username })
    .populate("categories")
    .populate({
      path: "transactions",
      model: "Transaction",
      populate: {
        path: "category",
        model: "Category",
      },
    });

  if (!user) {
    console.log("Username not found on login 🚫");
    return res.status(400).json("\nUser not found on login 🚫");
  }

  const isPasswordValid = await bcrypt.compare(password, user.password);

  if (!isPasswordValid) {
    console.log("\nPassword incorrect 🚫");
    return res.status(401).json("\nPassword incorrect 🚫");
  }

  if (!user.emailVerified) {
    console.log(`\nEmail not verified for ${user.username} 🚫`);
    return res.status(403).json({
      success: false,
      error: "Email not verified",
      message:
        "Please verify your email before logging in. Check your inbox for the verification link.",
    });
  }

  jwt.sign(
    { id: user._id, username: user.username },
    (process.env.JWT_SECRET ?? process.env.JWT_KEY) as string,
    { expiresIn: "7d" },
    (err, token) => {
      return res.status(200).json({
        success: true,
        token,
        user,
      });
    }
  );

  console.log("\nUser logged in successfully ✅");
};

const logout = (req: Request, res: Response) => {
  try {
    res.clearCookie("user");
    res.clearCookie("token");
    return res.status(200).json("User logged out successfully ✅");
  } catch (error) {
    console.error("Error logging out: ", error);
    return res.status(500).json("An error occurred during logout 🚫");
  }
};

const forgotPassword = async (req: Request, res: Response) => {
  try {
    const { email } = forgotPasswordSchema.parse(req.body);
    const user = await findUserByEmail(email);

    if (!user) {
      console.log("\nPassword reset requested for unknown email 🚫");
      return res.status(200).json({
        success: true,
        message: FORGOT_PASSWORD_MESSAGE,
      });
    }

    const token = crypto.randomBytes(32).toString("hex");
    user.passwordResetTokenHash = hashToken(token);
    user.passwordResetExpiresAt = new Date(
      Date.now() + RESET_TOKEN_TTL_MINUTES * 60 * 1000
    );
    await user.save();

    try {
      await sendPasswordResetEmail({
        to: user.email,
        username: user.username,
        token,
        expiresInMinutes: RESET_TOKEN_TTL_MINUTES,
      });
      console.log(`\nPassword reset email sent to ${user.email} ✅`);
    } catch (emailError) {
      user.passwordResetTokenHash = null;
      user.passwordResetExpiresAt = null;
      await user.save();
      console.error("Error sending password reset email:", emailError);
    }

    return res.status(200).json({
      success: true,
      message: FORGOT_PASSWORD_MESSAGE,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      const errors = error.issues.map((e) => e.message).join(", ");
      console.log("\nValidation error on forgot password 🚫:", errors);
      return res.status(400).json(errors);
    }

    console.error("\nUnexpected error on forgot password:", error);
    return res.status(500).json("An unexpected error occurred 🚫");
  }
};

const resetPassword = async (req: Request, res: Response) => {
  try {
    const { token, password } = resetPasswordSchema.parse(req.body);
    const user = await User.findOne({
      passwordResetTokenHash: hashToken(token),
      passwordResetExpiresAt: { $gt: new Date() },
    });

    if (!user) {
      console.log("\nInvalid or expired password reset token 🚫");
      return res.status(400).json({
        success: false,
        error: "Invalid or expired reset token",
      });
    }

    user.password = bcrypt.hashSync(password, 10);
    user.passwordResetTokenHash = null;
    user.passwordResetExpiresAt = null;
    user.updatedAt = new Date();
    await user.save();

    console.log(`\nPassword reset successfully for ${user.username} ✅`);
    return res.status(200).json({
      success: true,
      message: "Password has been reset successfully ✅",
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      const errors = error.issues.map((e) => e.message).join(", ");
      console.log("\nValidation error on reset password 🚫:", errors);
      return res.status(400).json(errors);
    }

    console.error("\nUnexpected error on reset password:", error);
    return res.status(500).json("An unexpected error occurred 🚫");
  }
};

const verifyEmail = async (req: Request, res: Response) => {
  try {
    const { token } = tokenSchema.parse(req.body);
    const user = await User.findOne({
      emailVerificationTokenHash: hashToken(token),
      emailVerificationExpiresAt: { $gt: new Date() },
    });

    if (!user) {
      console.log("\nInvalid or expired email verification token 🚫");
      return res.status(400).json({
        success: false,
        error: "Invalid or expired verification token",
      });
    }

    user.emailVerified = true;
    user.emailVerificationTokenHash = null;
    user.emailVerificationExpiresAt = null;
    user.updatedAt = new Date();
    await user.save();

    console.log(`\nEmail verified for ${user.username} ✅`);
    return res.status(200).json({
      success: true,
      message: "Email verified successfully ✅",
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      const errors = error.issues.map((e) => e.message).join(", ");
      console.log("\nValidation error on verify email 🚫:", errors);
      return res.status(400).json(errors);
    }

    console.error("\nUnexpected error on verify email:", error);
    return res.status(500).json("An unexpected error occurred 🚫");
  }
};

const resendVerification = async (req: Request, res: Response) => {
  try {
    const { email } = forgotPasswordSchema.parse(req.body);
    const user = await findUserByEmail(email);

    if (!user || user.emailVerified) {
      return res.status(200).json({
        success: true,
        message: RESEND_VERIFICATION_MESSAGE,
      });
    }

    const token = crypto.randomBytes(32).toString("hex");
    user.emailVerificationTokenHash = hashToken(token);
    user.emailVerificationExpiresAt = new Date(
      Date.now() + EMAIL_VERIFICATION_TTL_MINUTES * 60 * 1000
    );
    await user.save();

    try {
      await sendVerificationEmail({
        to: user.email,
        username: user.username,
        token,
        expiresInMinutes: EMAIL_VERIFICATION_TTL_MINUTES,
      });
      console.log(`\nVerification email resent to ${user.email} ✅`);
    } catch (emailError) {
      user.emailVerificationTokenHash = null;
      user.emailVerificationExpiresAt = null;
      await user.save();
      console.error("Error resending verification email:", emailError);
    }

    return res.status(200).json({
      success: true,
      message: RESEND_VERIFICATION_MESSAGE,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      const errors = error.issues.map((e) => e.message).join(", ");
      console.log("\nValidation error on resend verification 🚫:", errors);
      return res.status(400).json(errors);
    }

    console.error("\nUnexpected error on resend verification:", error);
    return res.status(500).json("An unexpected error occurred 🚫");
  }
};

export {
  register,
  login,
  logout,
  forgotPassword,
  resetPassword,
  verifyEmail,
  resendVerification,
};
