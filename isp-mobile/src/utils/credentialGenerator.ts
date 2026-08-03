/**
 * Generates system credentials based on client details.
 * Portal: firstname + 2 random digits (e.g., juan24)
 * PPPoE: First_Last (e.g., Juan_Delacruz)
 */
export const generateProvisioningData = (firstName: string, lastName: string) => {
  const cleanFirst = firstName.trim().toLowerCase().replace(/\s+/g, '');
  const cleanLast = lastName.trim().replace(/\s+/g, '');
  
  // Capitalize first letters for PPPoE formatting
  const capFirst = cleanFirst.charAt(0).toUpperCase() + cleanFirst.slice(1);
  const capLast = cleanLast.charAt(0).toUpperCase() + cleanLast.slice(1);

  const randomSuffix = Math.floor(10 + Math.random() * 90);

  return {
    portal_user: `${cleanFirst}${randomSuffix}`,
    portal_pass: '123456', // Default system password
    pppoe_user: `${capFirst}_${capLast}`,
    pppoe_pass: 'rps123',  // Standard PPPoE secret
    router_web_user: 'admin',
    router_web_pass: 'admin'
  };
};