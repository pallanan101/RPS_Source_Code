const jwt = require('jsonwebtoken');

const verifyTechOnly = (req, res, next) => {
    const token = req.header('Authorization');
    if (!token) return res.status(401).json({ error: 'Access Denied. No token provided.' });

    try {
        const actualToken = token.startsWith('Bearer ') ? token.slice(7, token.length) : token;
        const decoded = jwt.verify(actualToken, process.env.JWT_SECRET);
        
        // 👇 THE FIX: Grab the nested user object just like your other guard
        req.user = decoded.user;
        
        // STRICT CHECK: Must be 'tech'.
        if (req.user.role !== 'tech') {
            return res.status(403).json({ error: 'Classified Route: Tech Personnel Only.' });
        }
        
        next();
    } catch (err) {
        res.status(400).json({ error: 'Invalid Token' });
    }
};

module.exports = verifyTechOnly;