# Third-party notices

Wordlight's own source is under the MIT licence in `LICENSE`. It has no npm dependencies. This file lists the
third-party work it follows, ships with or connects to.

## Code

### QR code generator (Project Nayuki)
`dist/qr.mjs` encodes QR codes in the same steps as Project Nayuki's QR Code generator library
(https://www.nayuki.io/page/qr-code-generator-library), which is under the MIT licence:

> Copyright (c) Project Nayuki. (MIT License)
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of
> this software and associated documentation files (the "Software"), to deal in
> the Software without restriction, including without limitation the rights to
> use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
> the Software, and to permit persons to whom the Software is furnished to do so,
> subject to the following conditions:
>
> - The above copyright notice and this permission notice shall be included in
>   all copies or substantial portions of the Software.
> - The Software is provided "as is", without warranty of any kind, express or
>   implied, including but not limited to the warranties of merchantability,
>   fitness for a particular purpose and noninfringement. In no event shall the
>   authors or copyright holders be liable for any claim, damages or other
>   liability, whether in an action of contract, tort or otherwise, arising from,
>   out of or in connection with the Software or the use or other dealings in the
>   Software.

### Node.js
The source needs Node.js 20 or newer, installed separately. The portable Windows package built by
`tools/build-portable.mjs` includes the official Node.js runtime (`runtime/node.exe`) unchanged, with its licence
file from the same nodejs.org download in `runtime/LICENSE.txt`.

### Fonts
Two font families are bundled in `dist/`, so every screen looks the same without internet. They are variable fonts split
into WOFF2 subsets (`latin`, `ext` and `vi`), and `dist/fonts.css` loads them under the names in the last column. Both are
under the SIL Open Font License, Version 1.1, copied below.

| Font | Files | Copyright | Name in Wordlight |
| --- | --- | --- | --- |
| Inter, by Rasmus Andersson | `wl-sans-*.woff2` | Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter) | Wordlight Sans |
| Noto Serif and Noto Serif Italic, by Google LLC | `wl-serif-*.woff2`, `wl-serif-italic-*.woff2` | Copyright 2022 The Noto Project Authors (https://github.com/notofonts/latin-greek-cyrillic) | Wordlight Serif |

> SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
>
> PREAMBLE
> The goals of the Open Font License (OFL) are to stimulate worldwide
> development of collaborative font projects, to support the font creation
> efforts of academic and linguistic communities, and to provide a free and
> open framework in which fonts may be shared and improved in partnership
> with others.
>
> The OFL allows the licensed fonts to be used, studied, modified and
> redistributed freely as long as they are not sold by themselves. The
> fonts, including any derivative works, can be bundled, embedded,
> redistributed and/or sold with any software provided that any reserved
> names are not used by derivative works. The fonts and derivatives,
> however, cannot be released under any other type of license. The
> requirement for fonts to remain under this license does not apply
> to any document created using the fonts or their derivatives.
>
> DEFINITIONS
> "Font Software" refers to the set of files released by the Copyright
> Holder(s) under this license and clearly marked as such. This may
> include source files, build scripts and documentation.
>
> "Reserved Font Name" refers to any names specified as such after the
> copyright statement(s).
>
> "Original Version" refers to the collection of Font Software components as
> distributed by the Copyright Holder(s).
>
> "Modified Version" refers to any derivative made by adding to, deleting,
> or substituting -- in part or in whole -- any of the components of the
> Original Version, by changing formats or by porting the Font Software to a
> new environment.
>
> "Author" refers to any designer, engineer, programmer, technical
> writer or other person who contributed to the Font Software.
>
> PERMISSION AND CONDITIONS
> Permission is hereby granted, free of charge, to any person obtaining
> a copy of the Font Software, to use, study, copy, merge, embed, modify,
> redistribute, and sell modified and unmodified copies of the Font
> Software, subject to the following conditions:
>
> 1) Neither the Font Software nor any of its individual components,
> in Original or Modified Versions, may be sold by itself.
>
> 2) Original or Modified Versions of the Font Software may be bundled,
> redistributed and/or sold with any software, provided that each copy
> contains the above copyright notice and this license. These can be
> included either as stand-alone text files, human-readable headers or
> in the appropriate machine-readable metadata fields within text or
> binary files as long as those fields can be easily viewed by the user.
>
> 3) No Modified Version of the Font Software may use the Reserved Font
> Name(s) unless explicit written permission is granted by the corresponding
> Copyright Holder. This restriction only applies to the primary font name as
> presented to the users.
>
> 4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
> Software shall not be used to promote, endorse or advertise any
> Modified Version, except to acknowledge the contribution(s) of the
> Copyright Holder(s) and the Author(s) or with their explicit written
> permission.
>
> 5) The Font Software, modified or unmodified, in part or in whole,
> must be distributed entirely under this license, and must not be
> distributed under any other license. The requirement for fonts to
> remain under this license does not apply to any document created
> using the Font Software.
>
> TERMINATION
> This license becomes null and void if any of the above conditions are
> not met.
>
> DISCLAIMER
> THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
> EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
> MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
> OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
> COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
> INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
> DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
> FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
> OTHER DEALINGS IN THE FONT SOFTWARE.

## Bible text

No Bible text is stored in this repository.

The portable package includes the official, unchanged eBible.org archives below as seed packs, installed on first
start. Each archive contains its own copyright notice, and `bibles/BIBLES.txt` in the package lists them.

| Version | eBible.org id | Licence |
| --- | --- | --- |
| King James Version | eng-kjv2006 | Public domain outside the United Kingdom |
| American Standard Version | eng-asv | Public domain |
| World English Bible | engwebp | Public domain |
| Open Yoruba Contemporary Bible | yor | Copyright © 2009, 2017 Biblica, Inc. CC BY-SA 4.0 |

Open Yoruba Contemporary Bible: Biblica® Open Yoruba Contemporary Bible™. Copyright © 2009, 2017 by Biblica, Inc.
"Biblica" is a trademark registered in the United States Patent and Trademark Office by Biblica, Inc. Used with
permission. Licensed under CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). Source:
https://ebible.org/Scriptures/details.php?id=yor. Slides and saved shows that use it carry this credit.

**NKJV** (New King James Version, copyright © 1982 by Thomas Nelson) is not included anywhere. Wordlight looks it up
when asked, from the user's own licensed file, the user's own API.Bible key, or bolls.life, and shows the Thomas Nelson
copyright line with it.

## Online services
Used only when a lookup needs them. None of them receives shows, songs or keys, except that a user's own API.Bible key
is sent to API.Bible.

- bible-api.com: English verse lookups (https://bible-api.com/)
- AO Lab Free Use Bible API, bible.helloao.org: Yorùbá and other open translations (https://bible.helloao.org/)
- bolls.life: online NKJV and the Greek/Hebrew dictionary (https://github.com/Bolls-Bible/bain/blob/master/docs/API.md)
- API.Bible: NKJV with the user's own key (https://api.bible/terms-and-conditions)

## Songs and user data
Wordlight reads a FreeShow song library on the user's computer (https://freeshow.app/) and never changes it. No
FreeShow code, songs, lyrics, shows, images, keys or other user data are included in this repository or the portable
package.

## Verse listening (optional download)
Not included in the repository or the portable package. When the operator chooses **Download verse listening**,
Wordlight downloads these once from their publishers, checks each against a SHA-256 hash written in `listen.mjs`, and
keeps them in the data folder. They run on the user's computer; no audio or text is sent anywhere.

- sherpa-onnx (sherpa-onnx-node and sherpa-onnx-win-x64 2.0.1), Apache License 2.0, by the k2-fsa project
  (https://github.com/k2-fsa/sherpa-onnx). It includes ONNX Runtime (MIT License, https://github.com/microsoft/onnxruntime).
- NVIDIA Nemotron Speech Streaming English 0.6B, converted to ONNX (int8, 560 ms chunks) by the k2-fsa project, under the
  NVIDIA Open Model License Agreement (https://www.nvidia.com/en-us/agreements/enterprise-software/nvidia-open-model-license/).
  Source model: https://huggingface.co/nvidia/nemotron-speech-streaming-en-0.6b
