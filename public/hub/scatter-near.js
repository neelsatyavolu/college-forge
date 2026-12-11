// How past applicants near the student fared at one college. The window matches lib/scattergram-summary.ts
// (NEAR_GPA, NEAR_SAT), and like the odds (lib/odds-plan.ts localRecord) only final results count:
// a deferral or an unknown result is neither an admit nor a denial.
(function () {
  const NEAR_GPA = 0.1;
  const NEAR_SAT = 50;
  function nearYou(points, student) {
    if (!student || !Array.isArray(points)) return null;
    const near = points.filter((p) => p && p.gpa != null && p.sat != null && Math.abs(p.gpa - student.gpa) <= NEAR_GPA + 1e-9 && Math.abs(p.sat - student.sat) <= NEAR_SAT);
    const accepted = near.filter((p) => p.result === "Accepted").length;
    const decided = near.filter((p) => p.result === "Accepted" || p.result === "Denied" || p.result === "Waitlisted").length;
    return { near: near.length, decided, accepted, percent: decided ? Math.round((accepted / decided) * 100) : null };
  }
  if (typeof window !== "undefined") window.cfNearYou = nearYou;
  if (typeof module !== "undefined") module.exports = { nearYou };
})();
