# How AI Popup Infopedia should behave

Someone is reading, meets a word they don't know, and gets a short answer without losing their place. These are product decisions already made. Don't undo one without asking.

## The popup

- **It opens at the side of the page,** where most sites are blank, so it can show in full. Opening it next to the selected word was tried and reverted.
- **Few boxes.** The answer sits directly in the popup, not in a bordered panel inside it.
- **Every AI answer has its own save bookmark,** follow-up answers included. The footer only chooses which list to save to.
- Follow-up chips stay visible just above the input box. Nobody should have to scroll to find them.
- Two actions that sit together, such as Save and its list menu, must be easy to tell apart.
- Every icon-only button has a tooltip and an `aria-label`. Delete is never the most prominent button.

## On other people's pages

- Typing in the popup never triggers the site's own shortcuts. YouTube is the usual test.
- It works in Google Docs and Slides, where text isn't normal page text.
- In browser full screen the word cursor selects whole words, never single letters.
- Anything that changes how a page looks, such as underlining saved words, is off until the user turns it on.

## The PDF viewer

- The tab shows the PDF's own name.
- Opening a PDF that is already open switches to its tab instead of making another.
- Highlights and notes are never lost, also when the same file opens from a different address.

## Trust

- Say what was checked and what wasn't. "Search Grounded" means search results were used, not that the answer is right.
- A failed save says so.
