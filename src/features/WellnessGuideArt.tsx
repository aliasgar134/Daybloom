// Original, simplified educational drawings. These diagrams have no
// relationship to sensor records, symptoms, data entry or an individual's body.
function BrainDiagram() {
  return (
    <svg className="db-guide-art" viewBox="0 0 280 156" role="img"
      aria-label="Illustrative brain in side view, with broad folds and a small brain stem. No measurements.">
      <ellipse cx="140" cy="77" rx="100" ry="69" fill="#e5def8" />
      <g stroke="#654e81" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path fill="#d0b0d5" d="M147 91Q161 108 168 135L149 139Q147 129 143 121L125 108Z" />
        <path fill="#b6a4da" d="M152 93C164 71 202 69 212 89C222 110 195 124 175 119Q159 116 152 93Z" />
        <path fill="none" d="M165 96Q187 107 204 94M172 107Q189 115 203 104" />
        <path fill="#ffdbd2" d="M58 89C39 87 36 64 52 52C51 36 69 27 83 30C92 15 109 13 124 20
          C135 8 155 13 161 23C180 15 201 25 204 42C222 43 231 61 222 75C225 87 211 95 199 92
          Q182 92 170 88C159 94 148 98 136 97C120 112 101 119 86 107Q61 112 58 89Z" />
        <path fill="none" d="M83 30Q95 43 84 53Q72 56 74 70M124 20Q114 32 121 46Q128 58 114 68
          M161 23Q148 33 159 47Q174 56 167 71M204 42Q189 39 186 51Q181 62 191 70M52 52Q61 47 67 54
          M58 89Q60 77 81 80Q92 86 101 73Q109 66 127 72Q141 80 150 68
          M79 82Q91 91 86 107M105 98Q111 87 123 90L136 97M187 83Q196 74 211 80
          M104 44Q98 55 107 60M143 42Q134 54 142 57" />
      </g>
      <g fill="#8468a7">
        <circle cx="30" cy="100" r="3"/><circle cx="243" cy="57" r="3"/>
        <path d="M54 111Q54 120 63 120Q54 120 54 129Q54 120 45 120Q54 120 54 111Z" />
      </g>
    </svg>
  )
}

function BodyDiagram() {
  return (
    <svg className="db-guide-art" viewBox="0 0 280 156" role="img"
      aria-label="Simplified upper body from the front, showing the lungs and heart. No measurements.">
      <ellipse cx="140" cy="78" rx="100" ry="70" fill="#d4eada"/>
      <g strokeLinejoin="round" strokeWidth="2.5" strokeLinecap="round">
        <path fill="#fff2d8" stroke="#42745e" d="M123 16L121 33Q119 38 93 42C74 46 71 56 70 70L66 110
          L87 114L94 80L98 136Q136 148 182 136L186 80L193 114L214 110L210 70Q208 46 187 42
          Q162 37 159 33L157 16" />
        <path fill="none" stroke="#42745e" d="M99 49Q113 49 128 56M181 49Q165 49 152 56" />
        <path fill="#efc5af" stroke="#ae6a4d" d="M134 64C128 47 106 73 104 95Q102 115 115 111L131 105
          Q135 100 134 64ZM146 64C152 47 174 73 176 95Q178 115 165 111L149 105Q145 99 146 64Z" />
        <path fill="none" stroke="#46715b" d="M140 39V69L121 86M140 69L158 86M121 86L120 96M121 86L114 84
          M158 86L160 94M158 86L165 84" />
        <path fill="#d97870" stroke="#8c4447" d="M150 82C141 72 132 81 136 91Q138 99 155 107
          Q163 94 162 86Q160 77 150 82Z"/>
        <path fill="none" stroke="#42745e" d="M28 66Q46 50 53 70M252 66Q234 50 227 70M35 83Q46 77 52 86M245 83Q234 77 228 86" />
      </g>
    </svg>
  )
}

export function WellnessGuide() {
  return (
    <section className="card db-guide" aria-label="Habits and the body">
      <h2>Habits and the body</h2>
      <p className="db-well-hint">
        These simplified drawings explain general responses. They cannot show what has happened to your body.
      </p>
      <div className="db-guide-columns">
        <figure>
          <BrainDiagram />
          <figcaption>
            <h3>Attention and habits</h3>
            <p>
              A place, feeling or time of day can cue a familiar action. Noticing the cue can give you a
              moment to choose what happens next.
            </p>
          </figcaption>
        </figure>
        <figure>
          <BodyDiagram />
          <figcaption>
            <h3>Breathing and heartbeat</h3>
            <p>
              Stress or arousal can temporarily change your breathing or heartbeat. A phone log cannot
              measure those changes or explain a symptom.
            </p>
          </figcaption>
        </figure>
      </div>
      <details>
        <summary>Questions about pornography</summary>
        <p>
          How often you watch cannot tell you whether you have an addiction or physical damage.
          Daybloom has no way to measure your hormones or brain chemistry.
        </p>
        <p>
          You might notice lost sleep if you stay up later than planned, or less time for relationships
          and activities you enjoy. Many things can affect mood, focus and sexual function.
          A pattern in a journal cannot establish the cause.
        </p>
        <p>
          If the behaviour feels hard to control or interferes with daily life, a qualified mental health
          professional can help. Speak to a clinician about pain or persistent changes in sexual function.
        </p>
        <p className="db-well-hint">
          Further reading includes Mayo Clinic’s guide to compulsive sexual behavior and
          Grubbs and Gola, Journal of Sexual Medicine (2019), PMID 30621919.
        </p>
      </details>
    </section>
  )
}
