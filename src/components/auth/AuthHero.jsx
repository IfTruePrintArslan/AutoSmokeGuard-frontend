/* Left panel for auth pages — Tailwind utility version of the mockup .l-left */
import AuthBrand from './AuthBrand'

const STEPS = [
  { title: 'Upload footage', text: 'Add a traffic video or image from your device.' },
  { title: 'Vehicles are detected', text: 'Cars, motorcycles, buses and trucks are found in each frame.' },
  { title: 'Smoke is segmented', text: 'Visible exhaust smoke is outlined and graded by severity.' },
  { title: 'Get a PDF report', text: 'Download a report you can share.' },
]

export default function AuthHero() {
  return (
    <aside
      className="hidden md:flex w-full md:w-[54%] py-12 px-14 flex-col relative overflow-hidden text-white border-r border-line"
      style={{
        background:
          'radial-gradient(800px 600px at 20% -10%, rgba(255,255,255,.03), transparent 55%), radial-gradient(700px 500px at 110% 80%, rgba(255,255,255,.02), transparent 55%), #101010',
      }}
    >
      <AuthBrand />

      <div className="my-auto max-w-[520px]">
        <p className="text-[34px] font-[680] tracking-[-0.03em] leading-[1.18]">
          Vehicle smoke detection,<br />
          automated end to end.
        </p>
        <p className="text-[#a3a3a3] text-[14.5px] leading-[1.65] mt-4 mb-[30px] max-w-[460px]">
          Upload traffic footage and get severity-graded emission reports powered by
          deep-learning vehicle detection and smoke segmentation.
        </p>

        <ol className="max-w-[440px] flex flex-col gap-3.5">
          {STEPS.map((step, i) => (
            <li key={step.title} className="flex items-start gap-3.5">
              <span className="w-7 h-7 rounded-full border border-line-2 flex items-center justify-center text-[12px] font-semibold text-[#d4d4d4] flex-shrink-0">
                {i + 1}
              </span>
              <div>
                <b className="text-[13.5px] font-semibold block">{step.title}</b>
                <span className="text-[12.5px] text-[#8a8a8a] leading-[1.55]">{step.text}</span>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </aside>
  )
}
