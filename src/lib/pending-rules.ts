/** A150: the timeline a just-sent root post lands on: the main feed, or a group's timeline (see lib/pending-posts). */
export const pendingKey = (groupId?: string | null) => (groupId ? `group:${groupId}` : 'feed')
