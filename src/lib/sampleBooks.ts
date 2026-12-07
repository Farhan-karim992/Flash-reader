import type { BookContentRecord, BookRecord, ParsedChapter } from '../types/book';
import { pickCoverAccent } from './parsers';

const SAMPLE_CHAPTERS: ParsedChapter[] = [
  {
    title: 'Chapter I — Down the Rabbit-Hole',
    blocks: [
      {
        type: 'heading',
        level: 1,
        text: 'Chapter I — Down the Rabbit-Hole',
        chapterIndex: 0,
      },
      {
        type: 'paragraph',
        isFirstInChapter: true,
        text: 'Alice was beginning to get very tired of sitting by her sister on the bank, and of having nothing to do: once or twice she had peeped into the book her sister was reading, but it had no pictures or conversations in it, "and what is the use of a book," thought Alice "without pictures or conversations?"',
      },
      {
        type: 'paragraph',
        text: 'So she was considering in her own mind (as well as she could, for the hot day made her feel very sleepy and stupid), whether the pleasure of making a daisy-chain would be worth the trouble of getting up and picking the daisies, when suddenly a White Rabbit with pink eyes ran close by her.',
      },
      {
        type: 'paragraph',
        text: 'There was nothing so very remarkable in that; nor did Alice think it so very much out of the way to hear the Rabbit say to itself, "Oh dear! Oh dear! I shall be late!" (when she thought it over afterwards, it occurred to her that she ought to have wondered at this, but at the time it all seemed quite natural); but when the Rabbit actually took a watch out of its waistcoat-pocket, and looked at it, and then hurried on, Alice started to her feet, for it flashed across her mind that she had never before seen a rabbit with either a waistcoat-pocket, or a watch to take out of it, and burning with curiosity, she ran across the field after it, and fortunately was just in time to see it pop down a large rabbit-hole under the hedge.',
      },
      {
        type: 'paragraph',
        text: 'In another moment down went Alice after it, never once considering how in the world she was to get out again. The rabbit-hole went straight on like a tunnel for some way, and then dipped suddenly down, so suddenly that Alice had not a moment to think about stopping herself before she found herself falling down a very deep well.',
      },
      {
        type: 'paragraph',
        text: 'Either the well was very deep, or she fell very slowly, for she had plenty of time as she went down to look about her and to wonder what was going to happen next. First, she tried to look down and make out what she was coming to, but it was too dark to see anything; then she looked at the sides of the well, and noticed that they were filled with cupboards and book-shelves; here and there she saw maps and pictures hung upon pegs. She took down a jar from one of the shelves as she passed; it was labelled "ORANGE MARMALADE", but to her great disappointment it was empty: she did not like to drop the jar for fear of killing somebody underneath, so managed to put it into one of the cupboards as she fell past it.',
      },
      {
        type: 'blockquote',
        text: '"Well!" thought Alice to herself, "after such a fall as this, I shall think nothing of tumbling down stairs! How brave they\'ll all think me at home! Why, I wouldn\'t say anything about it, even if I fell off the top of the house!"',
      },
      {
        type: 'paragraph',
        text: 'Down, down, down. Would the fall never come to an end! "I wonder how many miles I\'ve fallen by this time?" she said aloud. "I must be getting somewhere near the centre of the earth. Let me see: that would be four thousand miles down, I think—" (for, you see, Alice had learnt several things of this sort in her lessons in the schoolroom, and though this was not a very good opportunity for showing off her knowledge, as there was no one to listen to her, still it was good practice to say it over) "—yes, that\'s about the right distance—but then I wonder what Latitude or Longitude I\'ve got to?"',
      },
    ],
  },
  {
    title: 'Chapter II — The Pool of Tears',
    blocks: [
      {
        type: 'heading',
        level: 1,
        text: 'Chapter II — The Pool of Tears',
        chapterIndex: 1,
      },
      {
        type: 'paragraph',
        isFirstInChapter: true,
        text: '"Curiouser and curiouser!" cried Alice (she was so much surprised, that for the moment she quite forgot how to speak good English); "now I\'m opening out like the largest telescope that ever was! Good-bye, feet!" (for when she looked down at her feet, they seemed to be almost out of sight, they were getting so far off).',
      },
      {
        type: 'paragraph',
        text: '"Oh, my poor little feet, I wonder who will put on your shoes and stockings for you now, dears? I\'m sure I shan\'t be able! I shall be a great deal too far off to trouble myself about you: you must manage the best way you can;—but I must be kind to them," thought Alice, "or perhaps they won\'t walk the way I want to go! Let me see: I\'ll give them a new pair of boots every Christmas."',
      },
      {
        type: 'paragraph',
        text: 'Just then her head struck against the roof of the hall: in fact she was now more than nine feet high, and she at once took up the little golden key and hurried off to the garden door. Poor Alice! It was as much as she could do, lying down on one side, to look through into the garden with one eye; but to get through was more hopeless than ever: she sat down and began to cry again.',
      },
      {
        type: 'paragraph',
        text: 'She generally gave herself very good advice, (though she very seldom followed it), and sometimes she scolded herself so severely as to bring tears into her eyes; and once she remembered trying to box her own ears for having cheated herself in a game of croquet she was playing against herself, for this curious child was very fond of pretending to be two people.',
      },
      {
        type: 'hr',
      },
      {
        type: 'paragraph',
        text: 'After a time she heard a little pattering of feet in the distance, and she hastily dried her eyes to see what was coming. It was the White Rabbit returning, splendidly dressed, with a pair of white kid gloves in one hand and a large fan in the other: he came trotting along in a great hurry, muttering to himself as he came, "Oh! the Duchess, the Duchess! Oh! won\'t she be savage if I\'ve kept her waiting!"',
      },
    ],
  },
  {
    title: 'Chapter III — A Caucus-Race and a Long Tale',
    blocks: [
      {
        type: 'heading',
        level: 1,
        text: 'Chapter III — A Caucus-Race and a Long Tale',
        chapterIndex: 2,
      },
      {
        type: 'paragraph',
        isFirstInChapter: true,
        text: 'They were indeed a queer-looking party that assembled on the bank—the birds with draggled feathers, the animals with their fur clinging close to them, and all dripping wet, cross, and uncomfortable.',
      },
      {
        type: 'paragraph',
        text: 'The first question of course was, how to get dry again: they had a consultation about this, and after a few minutes it seemed quite natural to Alice to find herself talking familiarly with them, as if she had known them all her life. Indeed, she had quite a long argument with the Lory, who at last turned sulky, and would only say, "I am older than you, and must know better"; and this Alice would not allow without knowing how old it was, and, as the Lory positively refused to tell its age, there was no more to be said.',
      },
      {
        type: 'paragraph',
        text: 'At last the Mouse, who seemed to be a person of authority among them, called out, "Sit down, all of you, and listen to me! I\'ll soon make you dry enough!" They all sat down at once, in a large ring, with the Mouse in the middle. Alice kept her eyes anxiously fixed on it, for she felt sure she would catch a bad cold if she did not get dry very soon.',
      },
      {
        type: 'paragraph',
        text: '"What IS a Caucus-race?" said Alice; not that she wanted much to know, but the Mouse had paused as if it thought that somebody ought to speak, and no one else seemed inclined to say anything. "Why," said the Dodo, "the best way to explain it is to do it." First it marked out a race-course, in a sort of circle, and then all the party were placed along the course, here and there.',
      },
      {
        type: 'paragraph',
        text: 'There was no "One, two, three, and away," but they began running when they liked, and left off when they liked, so that it was not easy to know when the race was over. However, when they had been running half an hour or so, and were quite dry again, the Dodo suddenly called out "The race is over!" and they all crowded round it, panting, and asking, "But who has won?"',
      },
    ],
  },
];

export function createSampleBook(): {
  book: BookRecord;
  content: BookContentRecord;
} {
  const title = "Alice's Adventures in Wonderland";
  const id = 'sample-alice-wonderland';
  return {
    book: {
      id,
      title,
      author: 'Lewis Carroll',
      format: 'epub',
      fileName: 'Alices-Adventures-in-Wonderland.epub',
      fileSize: 18432,
      coverAccent: pickCoverAccent(title),
      addedAt: Date.now(),
      lastOpenedAt: null,
      totalPages: 12,
      currentPage: 0,
      progressRatio: 0,
      bookmarks: [],
      toc: SAMPLE_CHAPTERS.map((ch, idx) => ({
        title: ch.title,
        chapterIndex: idx,
      })),
      isSample: true,
    },
    content: {
      id,
      format: 'epub',
      chapters: SAMPLE_CHAPTERS,
    },
  };
}
