export function simulatedValues(profile, step) {
  if (!['random', 'alerts'].includes(profile)) throw new Error('SIM_PROFILE must be random or alerts');
  if (profile === 'alerts') {
    const breach = step % 12 >= 3 && step % 12 < 9;
    return { battery: breach ? 10 : 80, temperature: breach ? 45 : 25, status: breach ? 'warning' : 'ok' };
  }
  const temperature = Number((20 + Math.random() * 20).toFixed(2));
  return { battery: Number((40 + Math.random() * 60).toFixed(2)), temperature, status: temperature > 35 ? 'warning' : 'ok' };
}
