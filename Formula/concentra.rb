class Concentra < Formula
  desc "Scheduled focus mode that blocks sites and apps during set hours"
  homepage "https://github.com/Noarex/concentra"
  url "https://github.com/Noarex/concentra.git",
      revision: "23bd7afe9078f4bbe7e31501c72dcb956a3bc803"
  version "2.0.0"
  license "MIT"

  depends_on "bash"
  depends_on "coreutils"
  depends_on "gnu-sed"
  depends_on "jq"
  depends_on :macos

  def install
    # use Homebrew's bash instead of macOS's bash 3.2
    inreplace "concentra", %r{\A#!/usr/bin/env bash}, "#!#{Formula["bash"].opt_bin}/bash"
    bin.install "concentra"
    bin.install_symlink "concentra" => "odak"
    bin.install_symlink "concentra" => "focus"
    pkgshare.install "concentra.conf", "extension"
    doc.install "README.md"
  end

  def caveats
    <<~EOS
      After installing (and after every update), run this once:
        sudo concentra --setup
      It installs /etc/concentra.conf and the 30-second check service, opens the
      Brave settings profile and explains how to set up the YouTube extension
      (to see that again later: concentra extension).

      To uninstall (removes the blocks, the settings and this package):
        sudo concentra uninstall
    EOS
  end

  test do
    assert_match "concentra", shell_output("#{bin}/concentra version")
  end
end
