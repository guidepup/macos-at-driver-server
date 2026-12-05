//
//  AudioUnitFactory.swift
//  MacOSATDriverServerExtension
//
//  Created by Z Goddard on 12/14/23.
//

import CoreAudioKit
import os

public class AudioUnitFactory: NSObject, AUAudioUnitFactory {
    var auAudioUnit: AUAudioUnit?

    public func beginRequest(with context: NSExtensionContext) {

    }

    @objc
    public func createAudioUnit(with componentDescription: AudioComponentDescription) throws -> AUAudioUnit {
        auAudioUnit = try MacOSATDriverServerExtensionAudioUnit(componentDescription: componentDescription, options: [])

        guard let audioUnit = auAudioUnit as? MacOSATDriverServerExtensionAudioUnit else {
            fatalError("Failed to create MacOSATDriverServerExtension")
        }

        return audioUnit
    }
    
}
