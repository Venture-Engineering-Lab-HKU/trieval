# TriEval experiment: message to share

We completed the TriEval sensitivity study using **five Gemini models**, **five prompt designs**, **five controlled persona attributes**, **four PDF representations**, and **7 varied pitch decks**.

The main result is that all four configuration choices affect the final evaluation, but by different amounts:

- **Model choice had a large impact.** Mean scores ranged by **15.4 points**, from **gemini-3.6-flash (61.9)** to **gemini-2.5-flash (77.3)**, with the deck, prompt, and persona held constant.
- **Prompt design had a smaller impact.** The full range was **2.7 points**. The structured prompt performed best at **70.4**, and increasing prompt complexity did not consistently improve the score.
- **Persona attributes had a major impact.** Strictness mattered most: the high-strictness persona scored the same decks **16.3 points lower** than the low-strictness persona on average. Risk tolerance and evidence orientation were the next most influential attributes.
- **PDF representation affected interpretation.** Original PDFs averaged **69.1**, while linearized text averaged **56**, a reduction of **13.1 points**. Text with spatial layout performed better than linear text, indicating that sequencing and layout carry information beyond the words alone.

Overall, TriEval is most sensitive to the selected model and persona strictness, moderately sensitive to PDF representation, and less sensitive to prompt complexity. These results demonstrate configuration sensitivity under this controlled protocol; they do not prove which hidden training or architectural differences inside Gemini caused the changes.
