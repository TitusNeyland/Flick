Pod::Spec.new do |s|
  s.name           = 'FlickVision'
  s.version        = '1.0.0'
  s.summary        = 'On-device PhotoKit and Vision analysis for Flick.'
  s.description    = 'Reads Photos resource sizes and computes sharpness, exposure, perceptual hashes, Vision feature prints, content hashes and text recognition entirely on device.'
  s.author         = 'Flick'
  s.homepage       = 'https://github.com/TitusNeyland/SwipePhotos'
  s.license        = { :type => 'MIT' }
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'Photos', 'Vision', 'CoreGraphics', 'StoreKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES'
  }

  s.source_files = '**/*.{h,m,mm,swift}'
end
