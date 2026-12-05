import remarkGfm from 'remark-gfm'
import remarkCjkFriendly from 'remark-cjk-friendly'
import type { PluggableList } from 'unified'

/**
 * Shared remark plugins for article/post/gallery markdown.
 * remark-cjk-friendly relaxes CommonMark left/right-flanking rules so
 * emphasis still parses when a closing delimiter is followed by a CJK
 * letter (for example a Korean particle after a quoted phrase).
 */
export const remarkPlugins: PluggableList = [remarkCjkFriendly, remarkGfm]
