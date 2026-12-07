import { Router } from "express";
import {
  register,
  login,
  logout,
  forgotPassword,
  resetPassword,
} from "../controllers/auth";

const router = Router();

router.post("/register", (req, res) => {
  register(req, res);
});

router.post("/login", (req, res) => {
  login(req, res);
});

router.post("/logout", (req, res) => {
  logout(req, res);
});

router.post("/forgot-password", (req, res) => {
  forgotPassword(req, res);
});

router.post("/reset-password", (req, res) => {
  resetPassword(req, res);
});

export default router;
