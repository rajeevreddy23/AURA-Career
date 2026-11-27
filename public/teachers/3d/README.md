# 3D teacher models

Drop one rigged, animated `.glb` per teacher here:

    professor.glb   friend.glb   simplifier.glb   coach.glb   expert.glb

When a file exists the classroom uses it automatically (full-body skeleton animation);
when it is missing the flat photo teacher is used instead.

Animation clips are matched by name (case-insensitive, partial match). Use any of:

| Board action | Clip name contains                |
|--------------|-----------------------------------|
| idle         | idle, stand, breath               |
| explain/talk | talk, explain, speak, gesture     |
| point        | point                             |
| write        | write, type, draw                 |
| count        | count, list, enumerate            |
| think        | think, ponder, scratch            |
| wave         | wave, greet, hello                |
| celebrate    | celebrate, cheer, clap, victory   |

Missing clips fall back to talk, then idle, and the body still turns toward the board.
Optional lip-sync: morph targets named jawOpen / mouthOpen / viseme_aa, or a bone named jaw.
