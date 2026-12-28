# Optional AAR discovery

In miniMAL search, expand **Search by description with AAR** to find anime or manga by story, themes, or mood. On a title's recommendations panel, expand **Similar titles with AAR** for semantic recommendations that suppress other entries in the seed's franchise.

Register at https://aarecords.tech/signup and copy your API key from https://aarecords.tech/dashboard. Registration includes a free API tier with daily quotas. Check https://aarecords.tech/pricing for current limits. AAR is an external service operated by the contributor. This feature uses your own key and quota.

The password field keeps the key in memory for the current page session. It is not saved to MAL-Sync settings, synced to a list provider, or included in backups. **Forget key** clears it. Restarting the page requires entering it again.

A request is made only after submitting the form. Search sends the description and media type to https://api.aarecords.tech. Recommendations send the selected title's public MyAnimeList ID, resolve it to an AAR work, and request related titles. Your watch history and list credentials are not sent. See https://aarecords.tech/privacy.

Both features default to the safe-for-work catalog. Results link to MyAnimeList through MAL-Sync's existing media navigation. Titles without a usable MyAnimeList ID are omitted. The existing title search and community recommendations continue to work independently. Requests have a 30-second timeout and no automatic retries. Closing the panel or changing title cancels an in-flight request.
