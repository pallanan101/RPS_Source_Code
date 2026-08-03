const jwt = require('jsonwebtoken');

function verifyTechOrAdmin(req, res, next) {
    // 1. Grab the token from the request header
    const token = req.header('Authorization');
    if (!token) return res.status(401).json({ error: 'Access denied. No token provided.' });

    try {
        // 2. Remove the "Bearer " prefix if it exists
        const actualToken = token.startsWith('Bearer ') ? token.slice(7, token.length) : token;
        
        // 3. Crack open the token using your secret key
        const decoded = jwt.verify(actualToken, process.env.JWT_SECRET);
        // Make sure it works for both flat and nested payloads
        req.user = decoded.user || decoded; 

        const role = req.user.role?.toLowerCase();

        // 4. Admins and Techs get FULL access to everything
        if (role === 'admin' || role === 'tech') {
            return next();
        }

        // 5. Field Staff get STRICTLY RESTRICTED access (Only to Registration tools)
        if (['lineman', 'repairman', 'installer', 'staff'].includes(role)) {
            const isGet = req.method === 'GET';
            const isPost = req.method === 'POST';
            const url = req.originalUrl;

            // Allow fetching dropdown data
            if (isGet && url.includes('/api/network/naps')) return next();
            if (isGet && url.includes('/api/clients/available-modems')) return next();
            if (isGet && url.includes('/api/clients/plans')) return next();
            if (isGet && url.includes('/api/staff')) return next();
            if (req.method === 'PUT' && url.includes('/api/staff/me/profile')) return next();
            
            // Allow submitting the registration
            if (isPost && url.includes('/api/clients/register')) return next();
            
            // Allow communication tools (Team Chat & Support)
            if (url.includes('/api/chat')) return next();
            if (url.includes('/api/support')) return next();
        }

        // 6. Clients can ONLY access their own specific Support Desk Chat
        if (role === 'client') {
            const url = req.originalUrl;
            if (url.includes(`/api/support/${req.user.id}/`)) return next();
            if (url.includes('/api/clients/me/dashboard')) return next();
            if (url.includes('/api/clients/me/profile')) return next();
        }

        // 7. Block all other unauthorized attempts
        return res.status(403).json({ error: 'Access denied. HQ clearance required.' });
    } catch (err) {
        res.status(400).json({ error: 'Invalid token.' });
    }
}

module.exports = verifyTechOrAdmin;
