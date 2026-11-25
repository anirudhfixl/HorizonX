import React from 'react';

interface WalletIconProps extends React.SVGProps<SVGSVGElement> {
  className?: string;
  size?: number;
}

/**
 * MetaMask fox mark. Symmetric, flat-colour construction on the original
 * 318.6 viewBox so it stays crisp from 16px up to hero sizes.
 */
export function MetaMaskLogo({ className = 'h-6 w-6', size, ...props }: WalletIconProps) {
  return (
    <svg
      viewBox="0 0 318.6 318.6"
      width={size}
      height={size}
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      data-wallet-icon="metamask"
      {...props}
    >
      <polygon points="80.2,206.8 87.9,162.1 103.7,138.2 142.2,104.1 159.3,113.7 176.4,104.1 214.9,138.2 230.7,162.1 238.4,206.8 210,249.9 159.3,278.4 108.6,249.9" fill="#CD6116" stroke="#CD6116" strokeLinecap="round" strokeLinejoin="round" />
      <polygon points="44.4,35.5 143.1,110.1 125.6,65.8" fill="#E17726" stroke="#E17726" strokeLinecap="round" strokeLinejoin="round" />
      <polygon points="274.2,35.5 175.5,110.1 193,65.8" fill="#E17726" stroke="#E17726" strokeLinecap="round" strokeLinejoin="round" />
      <polygon points="44.4,35.5 143.1,109.4 104.5,111.4 52,118.7" fill="#D7C1B3" stroke="#D7C1B3" strokeLinecap="round" strokeLinejoin="round" />
      <polygon points="274.2,35.5 175.5,109.4 214.1,111.4 266.6,118.7" fill="#D7C1B3" stroke="#D7C1B3" strokeLinecap="round" strokeLinejoin="round" />
      <polygon points="125.6,65.8 193,65.8 176.2,124.1 174.6,164.6 159.3,183.8 144.2,164.6 142.4,124.1" fill="#F6851B" stroke="#F6851B" strokeLinecap="round" strokeLinejoin="round" />
      <polygon points="36,207.2 52.3,265.5 108.6,249.9 80.2,206.8" fill="#E4761B" stroke="#E4761B" strokeLinecap="round" strokeLinejoin="round" />
      <polygon points="282.6,207.2 266.3,265.5 210,249.9 238.4,206.8" fill="#E4761B" stroke="#E4761B" strokeLinecap="round" strokeLinejoin="round" />
      <polygon points="103.7,138.2 87.9,162.1 144.2,164.6 142.2,104.1" fill="#E4761B" stroke="#E4761B" strokeLinecap="round" strokeLinejoin="round" />
      <polygon points="214.9,138.2 230.7,162.1 174.4,164.6 176.4,104.1" fill="#E4761B" stroke="#E4761B" strokeLinecap="round" strokeLinejoin="round" />
      <polygon points="87.9,162.1 112.6,210.2 87.9,206.8" fill="#233447" stroke="#233447" strokeLinecap="round" strokeLinejoin="round" />
      <polygon points="230.7,162.1 206,210.2 230.7,206.8" fill="#233447" stroke="#233447" strokeLinecap="round" strokeLinejoin="round" />
      <polygon points="108.6,249.9 142.4,233.7 113,210.8" fill="#E4761B" stroke="#E4761B" strokeLinecap="round" strokeLinejoin="round" />
      <polygon points="210,249.9 176.2,233.7 205.6,210.8" fill="#E4761B" stroke="#E4761B" strokeLinecap="round" strokeLinejoin="round" />
      <polygon points="112.6,210.2 142.4,255.6 112.6,249.9" fill="#CD6116" stroke="#CD6116" strokeLinecap="round" strokeLinejoin="round" />
      <polygon points="206,210.2 176.2,255.6 206,249.9" fill="#CD6116" stroke="#CD6116" strokeLinecap="round" strokeLinejoin="round" />
      <polygon points="142.4,124.1 159.3,113.7 176.2,124.1 159.3,183.8" fill="#C0AD9E" stroke="#C0AD9E" strokeLinecap="round" strokeLinejoin="round" />
      <polygon points="159.3,183.8 142.4,226.7 159.3,232.4 176.2,226.7" fill="#161616" stroke="#161616" strokeLinecap="round" strokeLinejoin="round" />
      <polygon points="159.3,226.7 142.4,255.6 159.3,261.3 176.2,255.6" fill="#F6851B" stroke="#F6851B" strokeLinecap="round" strokeLinejoin="round" />
      <polygon points="142.4,255.6 159.3,278.4 176.2,255.6 159.3,261.3" fill="#E4751F" stroke="#E4751F" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Official Phantom Ghost Brand Logo
 */
export function PhantomLogo({ className = 'h-6 w-6', size, ...props }: WalletIconProps) {
  return (
    <svg
      viewBox="0 0 128 128"
      width={size}
      height={size}
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      <rect width="128" height="128" rx="28" fill="#534bb1" />
      <path
        d="M100.5 75.2C96.3 89.4 82.2 99.6 65.8 99.6c-18.7 0-34.4-13.2-37.4-30.8C24.3 45.4 41.5 28 62.7 28c21.8 0 39.5 17.7 39.5 39.5 0 2.6-.3 5.2-1.7 7.7z"
        fill="#FFF"
      />
      <path
        d="M74.8 62.8a6.4 6.4 0 100-12.8 6.4 6.4 0 000 12.8zm-22.4 0a6.4 6.4 0 100-12.8 6.4 6.4 0 000 12.8z"
        fill="#534bb1"
      />
      <path
        d="M33 73.5c1.8 11.2 10.4 19.8 21.2 21.8-1.5-1.5-2.7-3.4-3.5-5.5-2.2-6.1-8.2-10.8-14.8-12.2-1-.2-2-.4-2.9-.6v-3.5z"
        fill="#e6e4ff"
        opacity="0.4"
      />
    </svg>
  );
}

/**
 * Official Gram Wallet Brand Logo
 * Official TON Gram Faceted Gemstone Crystal Mark
 */
export function GramWalletLogo({ className = 'h-6 w-6', size, ...props }: WalletIconProps) {
  return (
    <svg
      viewBox="0 0 56 56"
      width={size}
      height={size}
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Gram Wallet Logo"
      {...props}
    >
      <circle cx="28" cy="28" r="28" fill="#0098EA" />
      <path
        d="M37.5603 15.6277H18.4386C14.9228 15.6277 12.6944 19.4202 14.4632 22.4861L26.2644 42.9409C27.0345 44.2765 28.9644 44.2765 29.7345 42.9409L41.5381 22.4861C43.3045 19.4251 41.0761 15.6277 37.5627 15.6277H37.5603ZM26.2548 36.8068L23.6847 31.8327L17.4833 20.7414C17.0742 20.0315 17.5795 19.1218 18.4362 19.1218H26.2524V36.8092L26.2548 36.8068ZM38.5108 20.739L32.3118 31.8351L29.7417 36.8068V19.1194H37.5579C38.4146 19.1194 38.9199 20.0291 38.5108 20.739Z"
        fill="white"
      />
    </svg>
  );
}

/**
 * Official Tonkeeper Diamond Brand Logo
 */
export function TonkeeperLogo({ className = 'h-6 w-6', size, ...props }: WalletIconProps) {
  return (
    <svg
      viewBox="0 0 128 128"
      width={size}
      height={size}
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      <rect width="128" height="128" rx="28" fill="#0098EA" />
      {/* TON Gem Geometry */}
      <path
        d="M64 26L34 50l30 52 30-52-30-24z"
        fill="#FFFFFF"
      />
      <path
        d="M64 26L34 50h60L64 26z"
        fill="#FFFFFF"
        opacity="0.9"
      />
      <path
        d="M64 50L34 50l30 52V50z"
        fill="#26A8F0"
        opacity="0.35"
      />
      <path
        d="M64 50l30 0-30 52V50z"
        fill="#0077B5"
        opacity="0.2"
      />
    </svg>
  );
}

/**
 * Official TronLink Brand Logo
 */
export function TronLinkLogo({ className = 'h-6 w-6', size, ...props }: WalletIconProps) {
  return (
    <svg
      viewBox="0 0 128 128"
      width={size}
      height={size}
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      <rect width="128" height="128" rx="28" fill="#FF0613" />
      {/* Tron Geometric Diamond & T */}
      <path
        d="M64 24L30 54l34 50 34-50-34-50z"
        fill="#FFFFFF"
      />
      <path
        d="M64 36l-20 20h40L64 36z"
        fill="#FF0613"
      />
      <path
        d="M60 56h8v32h-8z"
        fill="#FF0613"
      />
      <path
        d="M64 24L30 54h68L64 24z"
        fill="#FFFFFF"
        opacity="0.92"
      />
    </svg>
  );
}

