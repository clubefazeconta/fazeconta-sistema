function requireAuth(req, res, next) {
  if (req.session && req.session.userId) {
    return next();
  }
  // API → retorna 401
  if (req.path.startsWith('/api/')) {
    return res.status(401).json({ error: 'Não autorizado' });
  }
  // Página → redireciona para login
  res.redirect('/login');
}

module.exports = { requireAuth };
