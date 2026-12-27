/**
 * "Copy prompt to select majors" on the List tab: what a student pastes into their own AI agent so it sets, school by
 * school, the majors they could really move into from the one they're applying in.
 */
export function majorsPrompt(picked: string[]): string {
  const interests = picked.length
    ? `The majors I'm interested in: ${picked.join(", ")}. Count closely related ones too (for example, information science next to computer science, or finance next to economics), and any other interests or switch-to majors in my Forge profile.`
    : "I haven't picked majors for the ranking yet. Suggest some from my Forge profile, ask me to confirm them, and save them with set_ranking_majors (majors) before the rest.";
  return `Use the Forge MCP to choose which majors count at each of my schools in the Forge ranking.

1. Read my data: get_shortlist (the major I'm applying in at each school), get_ranked_list (my schools, and majors_offered at each) and get_profile (my interests).
2. ${interests}
3. Go through every school. Starting from the major I'm applying in there, find which of those majors I could realistically switch into, or already be in. Check the school's own current pages on changing majors or colleges.
   - Count a major if switching is open, or needs only courses and grades most students can meet.
   - Leave it out if it's closed to current students, or if most who apply to switch are turned down.
   - If none of them work, count the closest match to the major I'm applying in.
   - If you can't find an official rule, don't change that school. Tell me instead.
4. Save with set_ranking_majors, using schools: [{school, majors}], up to 60 schools a call. Only use major keys the tool lists and the school offers. Leave out the top-level majors field, and don't use set_school_majors: that changes the major I'm applying to.
5. End with a table: school, applying in, majors counted, the rule that decided it, and a link. List the schools you left alone and why.`;
}
