import type { Express } from "express";
import { db } from "../db";
import { listings, users, categories, premiumPayments, type User } from "@db/schema";
import { eq } from "drizzle-orm";
import passport from "passport";
import { Strategy as LocalStrategy } from "passport-local";
import bcrypt from "bcryptjs";
import multer from "multer";

// Configure multer for memory storage
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit per file
  },
  fileFilter: (req, file, cb) => {
    // Accept images only
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed!'));
    }
  },
});

declare global {
  namespace Express {
    interface User extends User {}
  }
}

export function registerRoutes(app: Express) {
  // Auth routes
  passport.use(
    new LocalStrategy(async (username, password, done) => {
      try {
        const user = await db.query.users.findFirst({
          where: eq(users.username, username),
        });
        if (!user) return done(null, false);
        const match = await bcrypt.compare(password, user.password);
        if (!match) return done(null, false);
        return done(null, user);
      } catch (err) {
        return done(err);
      }
    })
  );

  passport.serializeUser((user: any, done) => {
    done(null, user.id);
  });

  passport.deserializeUser(async (id: number, done) => {
    try {
      const user = await db.query.users.findFirst({
        where: eq(users.id, id),
      });
      done(null, user);
    } catch (err) {
      done(err);
    }
  });

  app.post("/api/register", async (req, res) => {
    try {
      const { username, password, mobile } = req.body;

      // Check if user already exists
      const existingUser = await db.query.users.findFirst({
        where: eq(users.username, username),
      });

      if (existingUser) {
        return res.status(400).json({ error: "Username already exists" });
      }

      // Check if mobile already exists
      const existingMobile = await db.query.users.findFirst({
        where: eq(users.mobile, mobile),
      });

      if (existingMobile) {
        return res.status(400).json({ error: "Mobile number already registered" });
      }

      // Hash password
      const hashedPassword = await bcrypt.hash(password, 10);

      // Create user
      const newUser = await db.insert(users).values({
        username,
        password: hashedPassword,
        mobile,
      }).returning();

      res.json({ success: true, user: { id: newUser[0].id, username: newUser[0].username } });
    } catch (err) {
      res.status(500).json({ error: "Server error" });
    }
  });

  app.post("/api/login", (req, res, next) => {
    passport.authenticate("local", (err, user) => {
      if (err) return res.status(500).json({ error: "Server error" });
      if (!user) return res.status(401).json({ error: "Invalid credentials" });

      req.logIn(user, () => {
        res.json({ success: true, user: { id: user.id, username: user.username, isAdmin: user.isAdmin } });
      });
    })(req, res, next);
  });

  app.post("/api/logout", (req, res) => {
    req.logout(() => {
      res.json({ success: true });
    });
  });

  app.get("/api/user", (req, res) => {
    if (!req.user) {
      return res.status(401).json({ error: "Not authenticated" });
    }
    res.json({ 
      id: req.user.id, 
      username: req.user.username,
      mobile: req.user.mobile,
      isAdmin: req.user.isAdmin 
    });
  });

  // Listings routes
  app.get("/api/listings", async (req, res) => {
    const allListings = await db.query.listings.findMany({
      orderBy: (listings, { desc }) => [desc(listings.createdAt)],
      limit: 12,
    });
    res.json(allListings);
  });

  app.get("/api/listings/:id", async (req, res) => {
    const { id } = req.params;
    const listing = await db.query.listings.findFirst({
      where: eq(listings.id, parseInt(id)),
    });
    if (!listing) {
      return res.status(404).json({ error: "Listing not found" });
    }
    res.json(listing);
  });

  app.post("/api/listings", upload.array('images', 5), async (req: any, res) => {
    if (!req.user) return res.status(401).json({ error: "Login required" });

    try {
      // Convert uploaded files to base64 data URIs
      const imageDataUrls: string[] = [];
      
      if (req.files && Array.isArray(req.files)) {
        for (const file of req.files) {
          // Convert buffer to base64 and create data URI
          const base64 = file.buffer.toString('base64');
          const dataUri = `data:${file.mimetype};base64,${base64}`;
          imageDataUrls.push(dataUri);
        }
      }

      // Parse form data
      const listingData = {
        title: req.body.title,
        description: req.body.description,
        price: parseInt(req.body.price),
        categoryId: req.body.categoryId ? parseInt(req.body.categoryId) : null,
        images: imageDataUrls.length > 0 ? imageDataUrls : [],
        userId: req.user.id,
      };

      const newListing = await db.insert(listings).values(listingData).returning();

      res.json(newListing[0]);
    } catch (error) {
      console.error('Error creating listing:', error);
      res.status(500).json({ error: "Failed to create listing" });
    }
  });

  // Categories routes
  app.get("/api/categories", async (req, res) => {
    const allCategories = await db.query.categories.findMany();
    res.json(allCategories);
  });

  // Premium payment routes
  app.post("/api/premium-payments", upload.single('screenshot'), async (req: any, res) => {
    try {
      let screenshotDataUri = '';
      
      // Convert screenshot to base64 if uploaded
      if (req.file) {
        const base64 = req.file.buffer.toString('base64');
        screenshotDataUri = `data:${req.file.mimetype};base64,${base64}`;
      }

      const paymentData = {
        userId: parseInt(req.body.userId),
        listingId: parseInt(req.body.listingId),
        amount: parseInt(req.body.amount),
        duration: parseInt(req.body.duration),
        screenshot: screenshotDataUri || req.body.screenshot, // fallback to URL if provided
      };

      const payment = await db.insert(premiumPayments).values(paymentData).returning();
      res.json(payment[0]);
    } catch (error) {
      console.error('Error creating payment:', error);
      res.status(500).json({ error: "Failed to create payment" });
    }
  });

  // Admin middleware
  function requireAdmin(req: any, res: any, next: any) {
    if (!req.user?.isAdmin) {
      return res.status(403).json({ error: "Unauthorized" });
    }
    next();
  }

  // Admin routes
  app.get("/api/admin/stats", requireAdmin, async (req, res) => {
    const totalUsers = await db.query.users.findMany();
    const allListings = await db.query.listings.findMany();
    const totalPayments = await db.query.premiumPayments.findMany();

    res.json({
      totalUsers: totalUsers.length,
      activeListings: allListings.length,
      premiumListings: allListings.filter(l => l.isPremium).length,
      totalRevenue: totalPayments
        .filter(p => p.status === "approved")
        .reduce((sum, p) => sum + p.amount, 0),
      pendingPayments: totalPayments.filter(p => p.status === "pending").length,
    });
  });

  app.get("/api/admin/payments", requireAdmin, async (req, res) => {
    const payments = await db.query.premiumPayments.findMany({
      orderBy: (premiumPayments, { desc }) => [desc(premiumPayments.createdAt)],
    });
    res.json(payments);
  });

  app.put("/api/admin/payments/:id", requireAdmin, async (req, res) => {
    const { id } = req.params;
    const { status } = req.body;
    const updated = await db
      .update(premiumPayments)
      .set({ status })
      .where(eq(premiumPayments.id, parseInt(id)))
      .returning();
    res.json(updated[0]);
  });
}
