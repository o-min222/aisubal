-- A152 fix: mcp_waitlist_list was declared STABLE (0164), so PostgREST ran it in a read-only transaction and the
-- token check (tools__review_token → api__token → api__touch_token, which records last use) failed with
-- "cannot execute UPDATE in a read-only transaction" — agents saw "Request failed.". Every token-checking MCP RPC
-- is VOLATILE (mcp_review_queue_list etc.); this one is now too.
alter function public.mcp_waitlist_list(text, text, integer, integer) volatile;
-- PostgREST caches function volatility: reload, or it keeps opening the read-only transaction
notify pgrst, 'reload schema';
