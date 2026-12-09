import express from 'express';
const catalogRouter = express.Router();
catalogRouter.get('/curricula', (req, res) => res.json({ items: [], nextCursor: null }));
catalogRouter.get('/curricula/:curriculumId', (req, res) => res.json({ curriculum: null }));
export default catalogRouter;
