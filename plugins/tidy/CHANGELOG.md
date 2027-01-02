## 2.0.0

- “Name Polish” takes out every character that Windows doesn't allow in a name, also when there are several. Before, a name
  like `Report%3A%20Q3%2FQ4` stayed as it was
- Clean names keep their whole length. Before, they ended after 64 letters
- “Unbox Wrappers” works on a whole drive, too
- In a list of more than 5,000 items, unticking one no longer leaves out all those that aren't shown
- A rule whose `/pattern/` never comes to an end no longer stops Tidy for good
- It is a program of its own now and no longer needs Deno. It needs Glint 1.3.2
