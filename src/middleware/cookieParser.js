export const cookieParser = (req, res, next) => {
  const header = req.headers.cookie;
  req.cookies = {};
  if (header) {
    header.split(';').forEach(part => {
      const [k, ...v] = part.trim().split('=');
      if (k) req.cookies[k] = decodeURIComponent(v.join('='));
    });
  }
  next();
};
