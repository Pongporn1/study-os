/**
 * Soft macOS atmospheric wallpaper built strictly from plain DOM gradients & orbs
 * (no CSS filter/blur/pseudo-elements) so bilalgursen/liquid-glass WebGL2 lenses
 * can accurately capture and refract every colour ribbon and soft highlight.
 */
export function Wallpaper({ isDark }: { isDark: boolean }) {
  if (isDark) {
    return (
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 -z-20 overflow-hidden"
        style={{
          background:
            "linear-gradient(145deg, #070b18 0%, #0d1633 34%, #151436 65%, #0c192c 100%)",
        }}
      >
        <span
          className="absolute -top-28 -left-24 size-[34rem] rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(37, 99, 235, 0.52) 0%, rgba(37, 99, 235, 0.14) 48%, transparent 72%)",
          }}
        />
        <span
          className="absolute top-[10%] right-[-8%] size-[36rem] rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(168, 85, 247, 0.44) 0%, rgba(99, 102, 241, 0.14) 50%, transparent 72%)",
          }}
        />
        <span
          className="absolute bottom-[-18%] left-[18%] size-[40rem] rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(14, 165, 233, 0.40) 0%, rgba(20, 184, 166, 0.12) 48%, transparent 72%)",
          }}
        />
        <span
          className="absolute right-[12%] bottom-[8%] size-[26rem] rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(244, 63, 94, 0.30) 0%, rgba(249, 115, 22, 0.10) 48%, transparent 72%)",
          }}
        />
        <div
          className="absolute inset-x-0 top-[28%] h-44 opacity-45"
          style={{
            background:
              "linear-gradient(95deg, transparent 5%, rgba(56, 189, 248, 0.22) 28%, rgba(167, 139, 250, 0.26) 55%, rgba(244, 114, 182, 0.18) 82%, transparent 96%)",
          }}
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-20 overflow-hidden"
      style={{
        background:
          "linear-gradient(148deg, #dbeafe 0%, #e9e4ff 32%, #f5e6f8 62%, #d8f3f9 100%)",
      }}
    >
      <span
        className="absolute -top-28 -left-24 size-[34rem] rounded-full"
        style={{
          background:
            "radial-gradient(circle, rgba(56, 189, 248, 0.56) 0%, rgba(96, 165, 250, 0.22) 46%, transparent 72%)",
        }}
      />
      <span
        className="absolute top-[6%] right-[-10%] size-[36rem] rounded-full"
        style={{
          background:
            "radial-gradient(circle, rgba(192, 132, 252, 0.48) 0%, rgba(129, 140, 248, 0.18) 48%, transparent 72%)",
        }}
      />
      <span
        className="absolute bottom-[-16%] left-[14%] size-[42rem] rounded-full"
        style={{
          background:
            "radial-gradient(circle, rgba(251, 146, 60, 0.34) 0%, rgba(244, 114, 182, 0.18) 46%, transparent 72%)",
        }}
      />
      <span
        className="absolute right-[10%] bottom-[10%] size-[28rem] rounded-full"
        style={{
          background:
            "radial-gradient(circle, rgba(45, 212, 191, 0.40) 0%, rgba(56, 189, 248, 0.14) 50%, transparent 72%)",
        }}
      />
      <div
        className="absolute inset-x-0 top-[24%] h-48 opacity-65"
        style={{
          background:
            "linear-gradient(96deg, transparent 4%, rgba(59, 130, 246, 0.18) 26%, rgba(168, 85, 247, 0.20) 54%, rgba(251, 113, 133, 0.16) 80%, transparent 96%)",
        }}
      />
    </div>
  );
}
