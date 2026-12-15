// Copyright 2026, 123dx-svg. MIT License.

using UnrealBuildTool;

public class SmithUE : ModuleRules
{
	public SmithUE(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = ModuleRules.PCHUsageMode.UseExplicitOrSharedPCHs;

		PublicDependencyModuleNames.AddRange(
			new string[]
			{
				"Core",
				"CoreUObject",
				"Engine",
				"InputCore",
				"Json",
				"JsonUtilities",
				"DeveloperSettings"
			}
		);

		PrivateDependencyModuleNames.AddRange(
			new string[]
			{
				"UnrealEd",
				"EditorFramework",
				"EditorScriptingUtilities",
				"EditorSubsystem",
				"Slate",
				"SlateCore",
				"Projects",
				"AssetRegistry",
				"PhysicsCore",
				"LevelEditor",
				"Sockets",
				"Networking",
				"HTTP",
				"ApplicationCore",
			"RenderCore",
			"RHI",
			"Landscape",
				"Foliage"
			}
		);

		if (Target.bBuildEditor)
		{
			PrivateDependencyModuleNames.AddRange(
				new string[]
				{
					"AnimGraph",
					"AnimGraphRuntime",
					"Kismet",
					"KismetCompiler",
					"BlueprintGraph",
					"GraphEditor",
					"MaterialEditor",
					"PropertyEditor",
					"ToolMenus",
					"ImageWrapper",
					"AssetTools",
					"AudioEditor",
					"ContentBrowser",
					"ContentBrowserData",
					"Niagara",
					"NiagaraEditor",
					"Sequencer",
					"MovieScene",
					"MovieSceneTracks",
					"LevelSequence",
					"EnhancedInput",
					"InputBlueprintNodes",
					"UMG",
					"UMGEditor"
				}
			);

			// Keep module dependencies and compiled tool registrations on the same switch.
			bool useUE58Toolsets = Target.Version.MajorVersion == 5 && Target.Version.MinorVersion >= 8;
			PrivateDefinitions.Add("SMITHUE_UE58=" + (useUE58Toolsets ? "1" : "0"));
			if (useUE58Toolsets)
			{
				PrivateDependencyModuleNames.AddRange(new string[]
				{
					"PCG",
					"AIModule",
					"AIGraph",
					"BehaviorTreeEditor",
					"EnvironmentQueryEditor",
					"StateTreeModule",
					"StateTreeEditorModule",
					"GameplayStateTreeModule",
					"PropertyBindingUtils",
					"GameplayTags",
					"TraceServices",
					"BlueprintEditorLibrary",
					"BSPUtils",
					"StaticMeshEditor"
				});
			}
		}

		if (Target.bWithLiveCoding)
		{
			PrivateIncludePathModuleNames.Add("LiveCoding");
			DynamicallyLoadedModuleNames.Add("LiveCoding");
		}
	}
}
