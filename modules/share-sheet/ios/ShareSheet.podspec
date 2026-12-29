Pod::Spec.new do |s|
  s.name           = 'ShareSheet'
  s.version        = '1.0.0'
  s.summary        = 'Opens the iOS share sheet from the bottom on iPhone'
  s.description    = 'Opens the iOS share sheet from the bottom on iPhone'
  s.license        = 'UNLICENSED'
  s.author         = '3R ZeroWaste'
  s.homepage       = 'https://karmaverse.earth'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES', 'SWIFT_COMPILATION_MODE' => 'wholemodule' }
  s.source_files = '**/*.swift'
end
